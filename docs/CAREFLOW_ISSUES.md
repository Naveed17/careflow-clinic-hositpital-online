# CareFlow (D:\clinical-app): masle ki list

Version 1.0.98, 2026-11-28 ko check kiya. Paths `D:\clinical-app` ke andar ke hain.
Tarteeb: 🔴 pehle theek karo (paisa ya data ghalat ho sakta hai) · 🟠 jald · 🟡 baad mein.

---

## 🔴 1. Raat 12 se subah 5 baje tak tokens kal ki date par jate hain
- `src/main/backend/routes/tokens.routes.ts:29` aur `:42` mein aaj ki date
  `new Date().toISOString().slice(0, 10)` se banti hai. Ye **UTC** date hai.
  Pakistan UTC+5 hai, is liye raat 00:00 se 04:59 tak "aaj" ki jagah **kal** ki
  date aati hai.
- Asar: raat ke tokens kal ki list mein jate hain, token number kal ke silsile se
  chalta hai, aur din ki report ghalat banti hai.
- Yehi tareeqa `src/main/doctors/doctor.service.ts:73`,
  `src/main/backup/cloud-vault.service.ts:346` aur ~16 aur jagah bhi hai.
- Fix: aik helper `todayPK()` banao jo `Asia/Karachi` mein date de, aur har jagah
  wohi use karo.

## 🔴 2. Token delete karna "hard delete" hai, aur ghalat din ke appointments bhi mit sakte hain
- `src/main/tokens/token.service.ts:879` `deleteToken`:
  - Token, us ka Prescription aur us din ke **saare appointments** hamesha ke liye
    delete ho jate hain. Koi record nahi bachta ke kisne aur kyun delete kiya.
  - Din ki hadd `T00:00:00.000Z` (UTC) se nikalti hai, jab ke `createToken` local
    time (`localDayBoundsFromDateStr`) use karta hai. Is liye 5 ghante ke farq se
    **saath wale din ka appointment** bhi mit sakta hai.
- Fix: token ko delete ki jagah `CANCELLED` karo, aur wajah aur user save karo.
  Appointment ki hadd bhi local din se nikalo.

## 🔴 3. Tokens par role check nahi: koi bhi login wala refund ya delete kar sakta hai
- `src/main/backend/routes/tokens.routes.ts` mein kisi bhi route par
  `requireRole` nahi hai (invoices routes par hai). Lab technician ya pharmacist
  bhi fee refund, fee collect, token delete aur prescription edit kar sakta hai.
- Fix: refund, collect aur delete sirf admin aur receptionist ke liye.
  Prescription sirf doctor ke liye.

## 🔴 4. Refund aur collection ka koi hisaab (ledger) nahi
- `refundTokenFee` (`token.service.ts:857`) sirf `feeRefunded` ka total badhata hai.
  **Kab, kisne, kitna aur kyun** kuch save nahi hota. `collectTokenFee` mein bhi
  sirf `feeCollectedAt` ki aakhri date rehti hai.
- Poori app mein koi audit log nahi.
- Asar: din ke aakhir mein cash ka hisaab nahi mil sakta, aur ghalat refund ka
  pata nahi chalta.
- Fix: `Payment`/`CashTransaction` table mein har collection aur refund aik
  alag row ho (amount, method, user, waqt, wajah). Saath mein aik append-only
  `AuditLog`.

## 🔴 5. Wohi patient dobara aaye to purana DONE token wapas WAITING ho jata hai
- `token.service.ts:427` ke qareeb: agar patient ka usi din usi doctor ka token
  pehle se ho aur status `WAITING` na ho, to naya token banne ki jagah
  `updateTokenStatus(existing.id, 'WAITING')` chalta hai. Is se:
  - Doctor ka dekha hua (DONE) mareez dobara queue mein aa jata hai.
  - Naye visit ki fee nahi lagti, aur `feePaid`/discount purane hi rehte hain.
- Fix: DONE ya CANCELLED token ho to naya token banao (ya counter se poocho).
  Sirf WAITING token ko update karo.

## 🔴 6. Sync ke baad printed token number badal sakta hai
- `src/main/sync/sync.engine.ts:237` `renumberOnConflict`: do computers par
  aik hi number ka token ban jaye to sync ke waqt aane wale token ko **naya
  number** de diya jata hai. Mareez ke haath mein purane number ki parchi hoti
  hai. Yehi MR number ke saath bhi hota hai.
- Fix: har computer ka apna number range ya prefix ho, ya token number sirf aik
  "main" computer de. Kam az kam number badle to screen par warning aaye.

## 🟠 7. Token number `MAX()+1` se banta hai
- `token.service.ts:447` ke qareeb. Aik saath do tokens banen to takrao hota hai
  aur 5 dafa retry hota hai. Agar aakhri token delete ho jaye to wohi number
  dobara mil jata hai.
- Fix: `_AppSequence` jaisa atomic counter (date + doctor ke hisaab se).

## 🟠 8. `schema.prisma` asal database se match nahi karta
- `src/main/database/client.ts` (~1200 lines) raw SQL se tables aur columns
  banata hai jo `prisma/schema.prisma` mein nahi hain: `Prescription`,
  `ChatMessage`, `MedicineCategory`, `_DeletedRecord`, `_AppSequence`,
  `Token.feePaid/feeCollected/feeCollectedAt`, `Patient.notes`.
- Migrations folder 2026-07-29 par ruka hua hai.
- Asar: Prisma types ghalat hain, is liye code mein 295 jagah `$queryRawUnsafe` /
  `$executeRawUnsafe` aur type casts (`as { feeRefunded?: unknown }`) hain.
  Naya column bhoolna aasaan hai.
- Fix: schema file ko asal DB ke barabar karo, aur aage sirf Prisma migrations.

## 🟠 9. Data JSON text mein
- `Token.vitals`, `Prescription.medicines`, `Prescription.tests` string mein JSON
  hain. In par report ya search nahi ho sakti (masalan "is hafte BP > 140 wale").
- Fix: kam az kam vitals ke alag columns. Prescription items ki alag table.

## 🟠 10. Token statuses double hain
- `TokenStatus` mein `DONE` + `COMPLETED` aur `IN_PROGRESS` + `IN_CONSULTATION`
  dono hain. Reports mein kuch jagah aik gina jata hai aur kuch jagah doosra.
- Fix: aik aik rakho, purana data migrate karo.

## 🟠 11. CORS har origin ko credentials ke saath allow karta hai
- `src/main/backend/server.ts:57` `cors({ origin: true, credentials: true })`.
  LAN server `0.0.0.0` par sunta hai. Network par koi bhi web page browser ke
  zariye is API ko call kar sakta hai.
- Fix: sirf app ka apna origin aur LAN clients allow karo.

## 🟡 12. Build mein secrets jaane ka khatra
- `electron.vite.config.ts:12-19` `META_APP_SECRET` aur `WHATSAPP_TOKEN` ko
  `define` se build mein daal deta hai. Abhi `.env` mein ye nahi hain, is liye
  build saaf hai (check kiya). Lekin kisi ne `.env` mein daal diye to har
  installer mein chale jayenge.
- Fix: in dono ko `define` se nikal do; ye sirf license-server par rahen.

## 🟡 13. Pakistan ke hisaab se fields ki kami
- Patient mein guardian (S/O, D/O, W/O), CNIC, age unit (saal/maheene) aur
  WhatsApp nahi.
- Payment methods mein Easypaisa, JazzCash aur Credit (khata) nahi
  (`CARD`, `BANK_TRANSFER`, `MOBILE_WALLET` hain).
- Departments nahi; token types (Priority/Emergency/Test only) aur Sehat Card nahi.

## 🟡 14. Lab test sirf free text
- `LabOrder.test` aik string hai. Test catalogue, price, parameters, normal
  range aur High/Low flag nahi. Lab ki income ki report nahi ban sakti.

## 🟡 15. Chhoti cheezen
- `ChatMessage.audioData` aur `Prescription.thumbnail` mein files seedhi DB mein
  (base64) save hoti hain, is se DB aur sync bhaari hote hain.
- `electron.vite.config.1786194732806.mjs` aik purani temp file repo mein pari hai.
- Ghalti par `getJwtSecret` memory mein naya secret bana leta hai, to restart
  par sab log out ho jate hain (`src/main/backend/middleware/auth.ts:38`).
  Ye theek hai, lekin log mein warning ke ilawa user ko pata nahi chalta.

---

## Theek kya hai (inhein na chheren)
- UUID ids, soft delete (`isDeleted`) aur recycle bin.
- Paisa `Decimal` mein.
- Medicine batches expiry ke saath.
- Per-installation JWT secret (purana shared secret hata diya gaya hai).
- Sync LAN token se protected hai (`requireLanAuth`). MCP sirf loopback par hai.
- MUI theme, layout, waiting display aur awaaz mein announce: Carefellow mein
  yehi design liya jayega.
