# Event reliability verification

## Mobile browser captures

- [Player profile before and after](profile-before-after.jpg). The baseline on the left was captured at 430 CSS pixels from the live source commit, 3e7ab26. The candidate on the right was captured at 428 CSS pixels.
- [Attendance before and after](attendance-before-after.jpg). Foundry before and after, then Canyon Clash before and after, all captured at 428 CSS pixels.
- [Expanded timeline and occurrence details](reliability-history-428.jpg) and [zero-history state](reliability-empty-428.jpg), both at 428 CSS pixels.
- Browser checks also cover 320 px, long usernames, keyboard-accessible controls, 44 px timeline touch targets, overflow, original avatars, history pagination, corrections and bulk confirmation.

The requested branch has no personal profile section-ordering setting. The existing profile sections and Teamwork toggle remain available in the requested default order.

## Time from click to visible row status

Playwright Chromium at 428 CSS pixels ran each action five times with the same synthetic roster and a fixed 800 ms workspace POST delay. The initial timestamp came from the capturing click listener. A mutation observer detected row status, then a requestAnimationFrame callback recorded the elapsed time. These are UI latency measurements, separate from actual hosted network or database latency.

| Event | Action | Before median | After median |
| --- | --- | ---: | ---: |
| Foundry | No-show | 11 ms | 12 ms |
| Foundry | Excused | 829 ms | 13 ms |
| Foundry | Attended | 827 ms | 13 ms |
| Canyon Clash | No-show | 11 ms | 12 ms |
| Canyon Clash | Excused | 827 ms | 13 ms |
| Canyon Clash | Attended | 829 ms | 12 ms |

[Raw measurements](attendance-latency.jsonl)
