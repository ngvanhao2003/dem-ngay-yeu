# Checklist: testing on a real iPhone

Test build (HTTPS): https://ngvanhao2003.github.io/dem-ngay-yeu/

> **Project owner's decision (2026-12-14):** no iPhone is available for testing, so the Android results are accepted in place of Gate 1.
> **NOT YET TESTED ON A REAL IPHONE.** The checklist below still applies; run it when an iPhone is available.
>
> **Android results (OPPO Find X7 Ultra, Chrome, 2026-12-14):** installed as an app from Chrome, opens full screen, entering names and a date gives the right day count; with airplane mode on, after fully closing and reopening the app it still runs and the data is kept (tested and reported by the user). Not yet tested on Android: choosing photos, backup/restore, auto-update. The user approved Gate 1 based on these results.

Device: ______  iOS version: ______  Test date: ______

Mark each item: ✅ pass / ❌ fail (with a description and a screenshot).

## A. Install from Safari
- [ ] 1. Open the link in **Safari** (not Chrome or an in-app browser such as Zalo's).
- [ ] 2. Tap **Share** → **Add to Home Screen**.
- [ ] 3. Keep **Open as Web App** switched **on**, then tap Add.
- [ ] 4. The home screen shows the app's own icon (not a page screenshot) and the name "Love Days".

## B. Full screen
- [ ] 5. Opened from the icon, the app fills the screen with no Safari address bar.
- [ ] 6. Nothing is hidden behind the notch or the Home indicator.

## C. Data survives a restart
- [ ] 7. Enter a start date, both names, choose profile photos and change the theme color.
- [ ] 8. Swipe the app away completely and reopen it: data and photos are all there.

## D. Offline
- [ ] 9. Turn on **airplane mode** (Wi-Fi off too).
- [ ] 10. Open the app from the icon: it runs, the hours:minutes:seconds clock ticks, photos show.
- [ ] 11. Switch between screens (Home, Milestones, Settings): all work.

## E. Correct day count between midnight and 7 am
- [ ] 12. Open the app between 0:00 and 7:00 (Vietnam time), or set the start date to yesterday and compare with a calendar: the day count matches the calendar (not off by one).
- [ ] 13. Switch between "day 1" and "day 0": the count changes by exactly 1.

## F. Language
- [ ] 14. Settings → Language: switching between English and Tiếng Việt changes every text on screen, and the choice is kept after reopening the app.

## G. Backup and restore
- [ ] 15. Settings → **Back up to a file**: save to the **Files** app and see the file there.
- [ ] 16. Delete the app icon (data is lost), reinstall from Safari, use **Restore from a file** with that file: all data and photos come back.

## H. Auto-update
- [ ] 17. The developer deploys a small change (for example, one line of text).
- [ ] 18. With the network on, open the app (it may take 1–2 reopenings): the change shows.
- [ ] 19. Data and photos are still intact after the update.

## Result
Issues found:
1. ______

Conclusion: ☐ Pass (Android work may start)  ☐ Fail
Signed off by: ______
