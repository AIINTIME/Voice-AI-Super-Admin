"""Email templates for the tenants module."""

from html import escape


def password_email(tenant_name: str, admin_email: str, password: str, reset: bool) -> tuple[str, str, str]:
    """Return (subject, plain text, html) for the email that hands a password to a tenant admin."""
    subject = "Your password has been reset" if reset else "Your account is approved"
    intro = (
        "The password for your account was reset. Your old password no longer works."
        if reset
        else "Your account was approved. Use the details below to sign in."
    )
    note = "Sign in and change this password as soon as you can. Do not share it."

    text = (
        f"Hello,\n\n{intro}\n\n"
        f"Organisation: {tenant_name}\nLogin email: {admin_email}\nPassword: {password}\n\n{note}\n"
    )
    html = (
        '<div style="font-family:Arial,sans-serif;font-size:14px;color:#1a1a1a">'
        f"<p>Hello,</p><p>{escape(intro)}</p>"
        '<table style="border-collapse:collapse">'
        f'<tr><td style="padding:4px 12px 4px 0;color:#666">Organisation</td><td>{escape(tenant_name)}</td></tr>'
        f'<tr><td style="padding:4px 12px 4px 0;color:#666">Login email</td><td>{escape(admin_email)}</td></tr>'
        '<tr><td style="padding:4px 12px 4px 0;color:#666">Password</td>'
        f'<td style="font-family:Consolas,monospace;font-size:15px"><b>{escape(password)}</b></td></tr>'
        f"</table><p>{escape(note)}</p></div>"
    )
    return subject, text, html
