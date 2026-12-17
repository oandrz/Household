// Package mail sends the two plain-text emails Hearth's identity flows need:
// the magic-link sign-in link and the household invite. It is the adapter
// that owns the third-party mail dependency; usecase only ever sees the
// Mailer port.
package mail

import (
	"context"
	"fmt"
	"net"
	"strconv"

	gomail "github.com/wneessen/go-mail"
)

// SMTPMailer talks to an SMTP relay: TLS policy and (optional) authentication
// both come from configuration rather than being hardcoded, so the same
// mailer talks plain, unauthenticated SMTP to Mailpit in development
// (SMTP_ADDR=mailpit:1025, SMTPTLSMode "none") and mandatory-TLS,
// authenticated SMTP to whatever relay production trusts otherwise
// (SMTPTLSMode "mandatory", the default outside development -- see
// config.Config.SMTPTLSMode's doc comment for why no hosted relay accepts
// less). Message bodies are plain text by design -- there is no HTML
// template system to keep in sync with the design's copy.
type SMTPMailer struct {
	host     string
	port     int
	from     string
	baseURL  string // used only by SendEmailAlreadyInUse; every other caller hands over a fully-built url.
	username string
	password string
	tls      gomail.TLSPolicy
}

// NewSMTPMailer builds a mailer from config values. It never reads the
// environment itself -- config.Config already did that -- so each argument
// is exactly the like-named config.Config field: addr is SMTPAddr, from is
// SMTPFrom, baseURL is AppBaseURL, username/password are
// SMTPUsername/SMTPPassword (both "" means no SMTP AUTH), and tlsMode is
// SMTPTLSMode ("none", "opportunistic" or "mandatory" -- config.Load already
// rejects anything else, so the TLSMandatory fallback below is unreachable
// outside a test).
func NewSMTPMailer(addr, from, baseURL, username, password, tlsMode string) *SMTPMailer {
	host, port := splitAddr(addr)
	return &SMTPMailer{
		host: host, port: port, from: from, baseURL: baseURL,
		username: username, password: password, tls: tlsPolicyFromMode(tlsMode),
	}
}

// tlsPolicyFromMode maps config.Config.SMTPTLSMode's three accepted strings
// onto go-mail's own TLSPolicy type, kept as a small pure function so a unit
// test can pin the mapping without dialing anything.
func tlsPolicyFromMode(mode string) gomail.TLSPolicy {
	switch mode {
	case "mandatory":
		return gomail.TLSMandatory
	case "opportunistic":
		return gomail.TLSOpportunistic
	case "none":
		return gomail.NoTLS
	default:
		// Fail closed: a mode this code does not recognise must never mean
		// "send sign-in links in plain text".
		return gomail.TLSMandatory
	}
}

// splitAddr defaults to port 25 if addr carries no port or an unparsable
// one, rather than failing construction: NewSMTPMailer cannot return an
// error, and config.Load only checks that SMTP_ADDR is set, not its shape.
func splitAddr(addr string) (host string, port int) {
	h, p, err := net.SplitHostPort(addr)
	if err != nil {
		return addr, 25
	}
	n, err := strconv.Atoi(p)
	if err != nil {
		return h, 25
	}
	return h, n
}

// SendMagicLink emails the sign-in link. The subject and body are the
// design's voice, kept short: this is a transactional link, not marketing
// copy.
func (m *SMTPMailer) SendMagicLink(ctx context.Context, to, name, url string) error {
	body := fmt.Sprintf(
		"Hi %s,\n\n"+
			"Here's your sign-in link for Hearth:\n\n"+
			"%s\n\n"+
			"It expires in 15 minutes and works once. If you didn't ask for this, "+
			"you can ignore this email.\n",
		name, url,
	)
	return m.send(ctx, to, "Your Hearth sign-in link", body)
}

// SendInvite emails an invited member the link to join the household.
func (m *SMTPMailer) SendInvite(ctx context.Context, to, name, inviterName, url string) error {
	subject := fmt.Sprintf("%s invited you to Hearth", inviterName)
	body := fmt.Sprintf(
		"Hi %s,\n\n"+
			"%s has invited you to join their household on Hearth. Follow this "+
			"link to accept:\n\n"+
			"%s\n\n"+
			"If you weren't expecting this, you can ignore this email.\n",
		name, inviterName, url,
	)
	return m.send(ctx, to, subject, body)
}

// SendSignupLink mails the create-household link. No name: the sign-up request
// carries only an address.
func (m *SMTPMailer) SendSignupLink(ctx context.Context, to, url string) error {
	body := "Welcome to Hearth.\n\n" +
		"Use this link to set up your household. It works once, and expires in 24 hours.\n\n" +
		url + "\n\n" +
		"If you did not ask for this, you can ignore this email. Nothing has been created.\n"
	return m.send(ctx, to, "Set up your Hearth household", body)
}

// SendSignupForExistingAccount answers a sign-up request for an address that
// already has an account. It carries no token, and it exists so that both
// branches of a sign-up request send mail -- if only the fresh branch did, the
// absence of an email would reveal that an address is registered.
func (m *SMTPMailer) SendSignupForExistingAccount(ctx context.Context, to, signInURL string) error {
	body := "You already have a Hearth account for this address.\n\n" +
		"Sign in here:\n\n" + signInURL + "\n\n" +
		"If you have forgotten your password, that page can email you a one-time sign-in link.\n"
	return m.send(ctx, to, "You already have a Hearth account", body)
}

// SendEmailVerification mails the link that finishes adding this address to
// an account that signed up through Telegram.
func (m *SMTPMailer) SendEmailVerification(ctx context.Context, to, name, url string) error {
	body := "Hi " + name + ",\n\n" +
		"Open this link to finish adding this email address to your Hearth account. " +
		"You'll choose your password on that page. It works once, and expires in one hour.\n\n" +
		url + "\n\n" +
		"If you did not ask for this, you can ignore this email. Nothing has changed.\n"
	return m.send(ctx, to, "Finish adding this email to Hearth", body)
}

// SendEmailAlreadyInUse tells the owner of an address that someone tried to
// add it to another account. It carries no token: nothing was changed.
func (m *SMTPMailer) SendEmailAlreadyInUse(ctx context.Context, to string) error {
	body := "Someone tried to add this email address to a Hearth account, but it already belongs to one.\n\n" +
		"Nothing has changed. If you meant to add it, the account that already uses it can sign in at " +
		m.baseURL + "/sign-in\n"
	return m.send(ctx, to, "This email already has a Hearth account", body)
}

func (m *SMTPMailer) send(ctx context.Context, to, subject, body string) error {
	msg := gomail.NewMsg()
	if err := msg.From(m.from); err != nil {
		return fmt.Errorf("set from address: %w", err)
	}
	if err := msg.To(to); err != nil {
		return fmt.Errorf("set to address: %w", err)
	}
	msg.Subject(subject)
	msg.SetBodyString(gomail.TypeTextPlain, body)

	opts := []gomail.Option{gomail.WithPort(m.port), gomail.WithTLSPolicy(m.tls)}
	if m.username != "" {
		// SMTPAuthAutoDiscover negotiates the strongest mechanism the relay
		// offers, rather than this mailer guessing one (see its own doc
		// comment in go-mail). m.username != "" is the only gate: config.Load
		// already rejects a lone username or password, so a non-empty
		// username here always means a non-empty password too.
		opts = append(opts, gomail.WithSMTPAuth(gomail.SMTPAuthAutoDiscover),
			gomail.WithUsername(m.username), gomail.WithPassword(m.password))
	}
	client, err := gomail.NewClient(m.host, opts...)
	if err != nil {
		return fmt.Errorf("create smtp client: %w", err)
	}
	if err := client.DialAndSendWithContext(ctx, msg); err != nil {
		return fmt.Errorf("send mail: %w", err)
	}
	return nil
}
