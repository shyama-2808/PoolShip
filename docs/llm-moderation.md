# LLM moderation

**PoolShip does not use an LLM.** No part of the backend or the website calls a large
language model (no OpenAI, Anthropic, Gemini, local model or similar), and no AI library is
in `backend/requirements.txt` or `frontend/package.json`. So there is no LLM output to
moderate, and no prompt, model or moderation policy to document.

Every "smart" feature is a fixed, explainable rule or algorithm in `backend/app/services/`:

| Feature | How it is decided (no LLM) |
|---|---|
| Route matching | Distance maths (haversine × 1.25) and a 40 km corridor |
| Truck packing | First-fit decreasing packing by weight, volume and size |
| Compatibility of goods | A fixed rule table (e.g. food and medicine never with hazardous goods; chilled never with frozen) |
| Cost split | Pay-for-space formula, in whole paise |
| Dynamic pricing | Demand × urgency × fill, kept between 0.85 and 1.50 |
| Delay prediction | Time-of-day traffic model, stop times and rest breaks |
| Carbon savings | 0.28 L diesel per km, 2.68 kg CO₂ per litre |

## How user content is checked today

The places where users type free text or upload files are checked by rules and by people:

| User content | Check |
|---|---|
| KYC / GST document | Must be a data URL under about 2 MB; GSTIN must be 15 letters and digits; an **admin approves or rejects it by hand** before the user can book. |
| Dispute description and photo | Description needs at least 3 characters; an **admin reviews** every dispute and sets its status. |
| Rating comment | 1 to 5 stars, one rating per shipment per person; only the shipper and transporter of that trip can rate. |
| Shipment and truck text | Typed fields validated by Pydantic (numbers above zero, valid dates, windows that end after they start). |

## If an LLM is added later

If a future version adds an LLM (for example a support chatbot, reading GST certificates
automatically, or summarising disputes), this file should be filled in with:

1. Which model and provider is used, and for which feature.
2. What user data is sent to it (and that OTPs, KYC documents and phone numbers are not).
3. Input checks: length limits and blocking prompt-injection text in user fields.
4. Output checks: a moderation step before anything is shown to another user, and a human
   (admin) decision for anything that changes money, verification or a dispute.
5. Logging and how a user can report a bad answer.
