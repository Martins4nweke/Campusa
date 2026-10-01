VARSITOR — EMAIL + PUBLIC DEMO CORRECTION

Replacement source files:
- server/src/lib/mailer.js
- server/src/routes/demoRequest.js
- server/src/routes/applications.js
- server/src/routes/auth.js
- server/src/routes/studentAuth.js
- server/src/routes/admission.js
- server/src/jobs/registrationReminders.js
- client/src/pages/ApplyPortal.jsx

PowerShell one-click application:
  .\APPLY_EMAIL_DEMO_FIX.ps1 -ProjectRoot "C:\path\to\invigil-app"

The script automatically backs up the eight files before replacing them.

IMPORTANT EMAIL CONFIGURATION:
The SMTP credentials already present in the server environment are detected lazily,
so dotenv timing no longer prevents the mailer from seeing SMTP_* values.
For Brevo, SMTP_FROM should be a sender address that is VERIFIED in the Brevo account.
Do not use the SMTP login address as the visible sender unless Brevo explicitly allows it.
Recommended if verified:
  SMTP_FROM=u19394595@tuks.co.za

The demo endpoint is public and is mounted before authenticated routers. No staff/student
sign-in is required. A successful demo request now sends:
1) an internal notification to DEMO_REQUEST_EMAIL (or the existing contact address), and
2) an immediate confirmation to the person who submitted the request.

Applicant application submission now also sends an immediate submission confirmation email.
If email is temporarily unavailable, the application remains submitted and the portal tells
the applicant that the confirmation email could not be delivered.
