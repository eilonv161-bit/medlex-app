# MEDLEX Go-Live Checklist

המטרה של המסמך הזה היא לבדוק אם MEDLEX מוכן ל:

- בטא סגורה עם משתמשים אמיתיים
- פיילוט עם עמותה / קהילת פצועים
- שיווק רחב

## 1. חובה לפני בטא סגורה

- `Render` חי ועונה בכתובת הציבורית
- `GET /api/health` מחזיר `ok: true`
- `GET /api/health/ready` מחזיר `ok: true`
- `build` עובר
- `UI smoke` עובר
- אין מסך לבן במובייל
- אין גלילה אופקית במובייל
- אפשר להיכנס עם Google או במסלול fallback
- אפשר להעלות מסמך
- אפשר לפתוח מסמך
- אפשר לשמור תיעוד במפת גוף
- אפשר לראות משימות
- אפשר לייצא פלט `הכנה לרופא`

## 2. חובה לפני שיווק רחב

- אימות אמיתי של Google login מכמה מכשירים
- אחסון יציב למסמכים בפרודקשן
- בדיקת עומס בסיסית על upload ו־OCR
- בדיקת recovery לכשלי OCR
- ניסוחי פערים ומשימות נבדקו מול משתמשים אמיתיים
- בדיקת mobile מלאה על iPhone + Android
- מדיניות פרטיות ותנאי שימוש מעודכנים
- ביטול token-ים ישנים שנחשפו
- ניטור שגיאות frontend + backend
- סביבת פריסה שלא נרדמת אם יוצאים לשיווק

## 3. משתני סביבה נדרשים לפרודקשן

### חובה

- `NODE_ENV=production`
- `MEDLEX_STORAGE_ROOT=/opt/render/project/src/storage`

### חובה ל־Google / Supabase

- `VITE_APP_URL=https://medlex-app-1.onrender.com`
- `VITE_SUPABASE_URL=...`
- `VITE_SUPABASE_PUBLISHABLE_KEY=...`

### חובה אם עובדים עם Supabase server-side

- `SUPABASE_URL=...`
- `SUPABASE_SERVICE_ROLE_KEY=...`

### אופציונלי

- `CASE_PREP_USE_SUPABASE=false|true`
- `DATABASE_URL=...`
- `KNOWLEDGE_REINDEX_TOKEN=...`

## 4. הגדרות Supabase שחייבות להיות נכונות

ב־`Authentication -> URL Configuration`:

- `Site URL = https://medlex-app-1.onrender.com`
- `Redirect URL = https://medlex-app-1.onrender.com/`
- מומלץ להוסיף גם:
  - `https://medlex-app-1.onrender.com/auth/callback`

ב־`Authentication -> Sign In / Providers -> Google`:

- `Enabled`

## 5. בדיקות ידניות קצרות לפני כל שחרור

### דסקטופ

1. כניסה
2. העלאת מסמך PDF
3. פתיחת מסמך
4. פתיחת ניתוח מסמך
5. מעבר למפת גוף ושמירה
6. מעבר למשימות
7. מעבר להכנה לרופא
8. מעבר להכנה לוועדה

### מובייל

1. מסך פתיחה תקין
2. אין גלילה אופקית
3. ה־bottom nav גלוי
4. upload נוח ללחיצה
5. cards קריאים
6. dialogs לא נשברים

## 6. פקודות בדיקה

```bash
npm run build
CASE_PREP_USE_SUPABASE=false npm run test:ui
npm run go-live:check
```

## 7. החלטת שחרור

### מוכן לבטא סגורה

אם:

- כל פקודות הבדיקה עוברות
- השרת הציבורי חי
- auth עובד
- upload עובד
- mobile תקין

### עדיין לא מוכן לשיווק רחב

אם אחד מהבאים עדיין פתוח:

- Google login לא יציב
- OCR לא אמין מספיק
- מנוע התקנות לא מדויק מספיק
- פערים/משימות עדיין כלליים מדי
- זמן תגובה איטי מדי למשתמש חדש
