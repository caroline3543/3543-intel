# State 3573 frontend consolidation · Iteration 5

Production baseline `31b6baf088714e8310d277598c55601d0a4841c6`. Rollback deployment `dpl_4aH8ohFdPf7PxJ6CrCxyrtiVHKsH`. Preview branch `work/3573-frontend-consolidation-5`.

- Foundry and Canyon Clash retain their shared four-step registration flow and attendance views. Shared controls now provide consistent selection announcements, choice states and copy feedback across the planners. Foundry building assignment, event locks and attendance records keep their existing rules.
- Foundry and Canyon Clash Undo now checks the same event occurrence and editable plan before restoring the previous state. Newer edits or locks block it. Cross-legion moves and power writes require their existing edit workflows. A successful shared-workspace Undo reports a device save while sync progresses.
- Castle readiness and rally templates retain their commands and text. Copy feedback follows a successful clipboard write. The leadership report and Castle controls offer selectable text when browser permissions block copy.
- TAL remains paused in production. The review build includes a synthetic, tab-local TAL case at `/event-preview.html?event=tal`. Browser tests exercise substitute filtering, bulk selection and the registration lock independently of the combat role lock.

The existing visual references remain in [registration workspace](design-baselines/state-3573/registration-workspace/README.md) and [Castle joiners](design-baselines/castle-joiners/README.md). The browser captures below use sample data and emulated screen sizes. They preserve the existing step order and planner layouts.

- [3573-iteration5-tal-mobile.png](https://chatgpt.com/library?file_id=libfile_e8efd2a17e848191b3d033c59ee35ad5&account_id=personal)
- [3573-iteration5-castle-bulk.png](https://chatgpt.com/library?file_id=libfile_f0eba5459ad48191ad415bfbfcb3574c&account_id=personal)
- [3573-iteration5-canyon-attendance.png](https://chatgpt.com/library?file_id=libfile_a5bee61c0d288191be95e29f2e7063c6&account_id=personal)
- [3573-iteration5-foundry-registration.png](https://chatgpt.com/library?file_id=libfile_134c4aef0fe4819187d1f288b0b9734e&account_id=personal)

The branch runs the full repository and build checks plus browser verification for registered and substitute players, paste and assignments, the attendance clock and reliability history, Castle readiness and rally operations, TAL bulk locks, and copy success and fallback. Production rollout requires approval. No data migration is required.
