# Data Processing Agreement — template

**Draft — have a lawyer review before use.** This is not legal advice.

Between **[Clinic]** (controller / responsible party) and **FloeAI** (processor / operator).
Applies UK GDPR.

1. **Subject.** FloeAI provides WhatsApp appointment booking, reminders, a waiting list and a staff dashboard, for as long as
   the service agreement lasts.
2. **Data and people.** Patients and the people they book for: name, phone number, relationship, appointments, waiting-list
   entries, message content, consent and opt-out records. Clinic staff: email address, role, actions on patient records.
   Appointment data linked to a clinic can reveal health information and is treated as special category data. No medical
   records, diagnoses or prescriptions are to be entered.
3. **Instructions.** FloeAI processes the data only to provide the service and on the Clinic's written instructions.
4. **Confidentiality.** FloeAI's administration accounts have no access to patient data: they see clinic set-up details
   and totals only. Direct database access is limited to FloeAI staff who need it to run or repair the service, under a
   duty of confidentiality, and on the Clinic's instruction where it involves the Clinic's patient data.
5. **Security.** Encrypted connections; each clinic's data separated by database access rules; WhatsApp access tokens
   encrypted; access to patient records, exports, deletions and setting changes logged.
6. **Sub-processors.** The Clinic authorises:

   | Sub-processor | Purpose | Location |
   |---|---|---|
   | Supabase | Database and logins | London (eu-west-2) |
   | Vercel | Application hosting | London (lhr1) |
   | Meta (WhatsApp Business Platform) | Message delivery | Global |
   | [Email provider] | Staff sign-in and invitation emails | [location] |

   FloeAI gives at least [30] days' notice of a new sub-processor, and the Clinic may object.
7. **Helping the Clinic.** The dashboard lets the clinic owner export and delete a patient's data. FloeAI helps with other
   requests, impact assessments and regulator questions.
8. **Breaches.** FloeAI tells the Clinic without undue delay, and within [48] hours, of a personal data breach.
9. **Retention and end of contract.** Message content is deleted after the clinic's retention setting (default 365 days).
   At the end of the service FloeAI returns or deletes the data within [30] days, including from backups as they expire.
10. **Audit.** FloeAI provides information reasonably needed to show compliance.

Signed for the Clinic: ______________   Signed for FloeAI: ______________   Date: ______
