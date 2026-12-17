# PapiConnect requirements

- Mobile-first 18+ adult connection website with dark charcoal/black UI and deep red accents.
- Landing view must clearly offer Make a Request and Browse Available Options.
- First visit must be blocked by a strong age gate until the visitor confirms 18+.
- Request form fields: connection type, gender, preferred gender, age (18+), location, optional description max 300, optional WhatsApp number.
- Request submissions need client and server validation/sanitization, CSRF defense, rate limiting (3/IP/hour), CAPTCHA integration point, and private storage.
- Never expose submitter phone numbers publicly; request page itself must not display the destination WhatsApp number.
- Browse cards use realistic placeholder data only and include Contact on WhatsApp buttons linking to https://wa.me/2349024183050.
- Footer links: Terms, Privacy Policy, 18+ Only.
- Successful submit copy: “Your request has been received. We will review it shortly.”
