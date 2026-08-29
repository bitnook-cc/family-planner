# Product requirements (draft)

## Vision

Homebase is a calm, shared household dashboard. It combines schedules, responsibilities, checklists, weather, and short practical reminders into a display that answers what is happening, what is next, and what needs attention.

It is not intended to reproduce every feature of Google Calendar or a general-purpose task manager.

## Primary surfaces

### Wall display

- Optimized first for a 14-inch Android tablet mounted in portrait orientation on a kitchen wall and viewed from one to three metres away.
- Fully support both portrait and landscape orientations without requiring separate configuration.
- Always-on or motion-woken kiosk experience.
- Useful at a glance; common questions should not require touch.
- Large touch targets for quick household interactions.
- Context changes by time of day without hiding important items.
- A persistent navigation bar provides focused Calendar, Tasks, Checklists, and other enabled views.
- Preserve the same information hierarchy and available actions when orientation changes, while allowing components to reflow rather than merely scale down.

### Phone

- Fast capture and editing.
- Shopping-list use while away from home.
- Photo import for school notices and similar documents.
- Notifications and reminders.

### Desktop

- Comfortable setup, bulk editing, calendar connection, and household administration.

## Users and access

- A household contains adult accounts and child profiles.
- Each adult account belongs to exactly one household. The service supports many mutually isolated households, but does not need household switching for an account.
- Adults sign in using their individual Google accounts.
- A first-time sign-in without an invitation creates a new household. A first-time sign-in matching a pending invitation joins the inviter's household instead.
- A profile is a household identity separate from its login identity. It has a name, distinct accent colour, avatar or initials, and optional linked account.
- A child profile can later be promoted to an account without changing its profile ID, colour, assignments, completion history, or calendar associations.
- Adults can administer the household and integrations.
- Children initially use the shared wall session without an account.
- A wall device has a persistent household session. Normal planner interactions do not require a PIN; settings can optionally be protected by a device-local adult PIN.

## Product principles

1. **Glanceable first.** Show the smallest amount of information needed to act.
2. **People, not calendars.** Household profiles and their distinct colours organize information from multiple calendar sources.
3. **One quick capture path.** Adding an event, task, checklist item, or shopping item should start from the same obvious action.
4. **Progressive detail.** The wall shows summaries; tapping reveals details; phones and desktop handle complex editing.
5. **Calm by default.** Avoid dense grids, tiny text, and constant attention-seeking animation.
6. **Resilient display.** The wall remains useful during a temporary internet outage.

## Visual direction

- Calm, minimal surfaces with restrained typography and generous spacing.
- Neutral base colours with one distinct, accessible accent colour for each household profile.
- Profile colours identify ownership and participation without colouring entire screens.
- Stable navigation and layout; animation is reserved for meaningful state changes.

## MVP requirements

### 1. Household and members

- Create a household and invite another adult.
- Allow an invitation to create a new linked adult profile or promote an existing unlinked profile without changing that profile's ID, colour, or assignments.
- Add members who do not need their own login.
- Assign a stable colour and display identity to each member.
- Configure household timezone, address or general location, and week-start preference.

### 2. Today dashboard

- Show the date, current weather summary, and the household's next important items.
- Show today's schedule with full-sized profile icons rather than relying on small colour dots.
- Show a prominent **Next up** item with start time and countdown.
- Show overdue and due-today responsibilities.
- Show a compact preview of tomorrow.
- Automatically emphasize morning preparation, afternoon pickup/activities, evening responsibilities, or tomorrow preparation based on time of day.
- Keep the overall layout and navigation stable while emphasis changes, so household members do not have to relearn the screen throughout the day.
- Allow switching from the adaptive dashboard to focused Calendar, Tasks, and Checklists tabs at any time.

### 3. Calendar and events

- Default to a day view with time on the vertical axis and one event column per household member. Unassigned events appear once in a separate Household column immediately after the time axis and before member columns; hide it on days without household events.
- Provide an off-by-default **Household view** sliding switch in the daily calendar summary, opposite the schedule/date. Show the event count on a separate line beneath the switch. Household view renders every event once in a single Household column instead of splitting events across member columns and disables page-level horizontal calendar scrolling while active.
- Provide a combined week view with time on the vertical axis and one column per day.
- Provide a month view with days arranged in a conventional seven-column grid, using compact day columns on narrow screens.
- Keep the day view's seven-day picker compact and independently horizontally scrollable when it cannot fit the viewport.
- On wider screens, left-align the previous / Today / next date-navigation group within the calendar-controls row.
- Let the main content surface own calendar scrolling in both axes: calendars expand to their full height, fixed navigation never overflows horizontally, and wide calendar content moves as one surface. Keep the calendar page title and current-view summary horizontally anchored to the viewport while the grid moves beneath them. On mobile, the full top header and calendar controls scroll away vertically while the compact calendar header remains sticky.
- Google Calendar is the source of truth for events; the application keeps a local synchronized projection for fast dashboards and cached viewing.
- Start background event synchronization as soon as a signed-in household has a selected calendar; synchronization must not depend on opening the dashboard or Calendar tab.
- Persist the latest event projection on the device, refresh it periodically and when connectivity or focus returns, and use it to power every event view while offline.
- Each adult can connect Google Calendar access independently from signing in.
- Discover and allow selection from the calendars visible to a connected account, including primary, owned, shared, and subscribed calendars. Respect each calendar's actual read/write access role.
- Configure one writable shared Google Calendar as the household default.
- During onboarding, first offer the adult's existing writable calendars for selection.
- Also offer an explicit **Create new calendar** option. A newly created calendar is owned by the adult performing setup and can be shared with the other connected adults with write access.
- Map selected calendars to one or more household profiles for colour and grouping.
- Create events in the household's default calendar unless the user explicitly selects another writable calendar.
- Create and edit events in the application by writing through to Google Calendar.
- Suggest event locations with Google Places autocomplete. Selecting a suggestion writes Google's canonical formatted address to the Calendar event, while free-text entry remains available if suggestions cannot be loaded.
- Assign an event to zero or more household profiles independently of its Google Calendar attendees.
- Store assigned stable profile IDs in a namespaced Google Calendar shared extended property on writable events. This keeps the assignment on the authoritative event without inviting child profiles or exposing it in the normal Google Calendar UI.
- Use attendees only for real Google account invitations and RSVP state; profile assignment must not send an invitation.
- Support Google Calendar's native event attributes plus the planner's profile-assignment extended property rather than maintaining separate planner-only event fields in the MVP.
- Handle recurring events, all-day events, attendees, reminders, locations, descriptions, conferencing, cancellations, and timezone data as supplied by Google Calendar.
- Render all-day and timed multi-day events on every occupied date, place them before ordinary events in each day, and label each segment with its position such as `2/4`.
- Preserve calendar, event, recurrence, and version identifiers so synchronization is idempotent and deletions can be reconciled.
- Calculate **leave by** time from the household location to an event's Google Calendar location using Google Maps routing and traffic estimates.
- When an event has no usable location, omit the leave estimate rather than asking for duplicate planner-only event data.
- For an event on a read-only calendar, initially derive profile display from calendar-to-profile mapping and recognized attendees.
- Allow a household member to override an event's display colour locally. Make it clear that this colour is visible only in Homebase and is not written to Google Calendar.
- Preserve local overrides across calendar resynchronization and remove them when the source event is permanently deleted.

### 4. Tasks and routines

- Create one-off and recurring tasks.
- Keep tasks and checklists in Homebase's own database; do not depend on Google Keep.
- Assign a task to zero or more household profiles. An unassigned task belongs to the household.
- Mark tasks complete from the wall with one tap.
- Show completion state across devices quickly.
- Support due date, optional due time, and short notes.
- For the MVP, support a deliberately simple recurrence set: every day, weekdays, and weekly from the selected start date.
- Keep recurrence rules structured so selected days, alternating weeks, monthly patterns, intervals, and end dates can be added later without changing task ownership or completion history.
- Evaluate recurrence in the household timezone.
- Keep rewards, points, and streaks out of the MVP data model unless the family actually wants them.

### 5. Checklists

- Create reusable named checklists such as Morning, Leaving, School Bag, or Closing the House.
- A checklist contains ordered items that can be checked independently.
- Items may be assigned to zero or more profiles.
- A checklist can run daily, on weekdays, weekly from its selected start date, or as a one-off routine.
- Support starting a fresh checklist run without losing the template or prior completion history.
- Every recurring checklist occurrence starts with all items unchecked.
- Incomplete items never carry into the next occurrence; the previous run is retained in history exactly as it ended.
- Show the contextually relevant checklist on the adaptive dashboard.
- Defer rewards and streaks while preserving enough completion history to add them later.

### 6. Shopping

- Maintain a first-class shared shopping list grouped by simple categories.
- Each item supports a name, optional quantity and unit, optional category, optional note, completion state, and creation time.
- Add and complete shopping items quickly from phone or wall.
- Keep the 500 most recently completed unique products on the current device, including name, category, unit, and note. Confirming a matching suggestion immediately adds it with those remembered details.
- Provide a phone-optimized supermarket view with large completion targets and completed items separated from active items.
- Propagate additions and completion changes quickly between household devices.
- Keep shopping items independent from recurring checklist templates and runs.
- Meal planning, recipes, pantry inventory, and automatic ingredient calculation are outside the MVP.

### 7. Quick capture

- A global add action offers Event, Task, Checklist item, and—if retained as a separate feature—Shopping item.
- Remember sensible defaults based on the device and current view.
- Voice and natural-language parsing are later enhancements; the MVP capture flow must remain fast without them.

### 8. Weather

- Show current conditions and today's high/low for the configured household location.
- Highlight weather that changes an immediate household decision, such as rain near school pickup time.
- Keep the weather provider behind an adapter so cost, licensing, and data quality can be evaluated independently.
- Let an adult configure a household city, suburb, postcode, address, or named place from PIN-protected Settings using the same Google Places autocomplete. Store its canonical formatted address and coordinates for weather and future travel-time calculations.
- Cache the last successful forecast on each device and continue displaying it with a stale indicator during temporary outages.

### 9. Household reminders and audible alerts

- Create one-off, daily, weekday, or weekly reminders with a title, optional note, time, and optional profile assignments.
- Treat an unassigned reminder as a household reminder.
- Show a full-screen alert when a reminder becomes due while Homebase is open.
- Repeat an audible signal on the active device until a household member acknowledges the current occurrence.
- Synchronize an acknowledgement across household devices and retain it separately for each recurring occurrence.
- Stop the local sound immediately when acknowledged, including while temporarily offline, and retry synchronization when connectivity returns.
- Keep audible-alert enablement as a device-local preference. If the browser blocks audio before a user gesture, show an explicit control to enable it.
- Provide a one-shot **Test notification** control beside the audible-alert setting without changing the saved sound preference.
- Audible in-app alerts do not imply background delivery after Homebase is closed or suspended; that requires the separate Web Push milestone.

### 10. Kiosk and ambient behaviour

- Installable PWA with a standalone display mode, compliant 192px and 512px icons, and an installation shortcut in Settings.
- Dedicated wall route with no browser-oriented navigation chrome.
- Prevent accidental session logout from the normal wall UI.
- When enabled, require the device-local settings PIN before opening account or integration settings.
- Optional Google Photos picture mode after configurable inactivity, with an immediate return to the dashboard on touch or app resume.
- Let adults select albums or photo collections in Google Photos and optionally filter this device's rotation to one selected source.
- Keep picture-mode enablement, idle delay, album filter, and slide timing as device-local preferences.
- Show a calm, full-screen photo treatment with a prominent clock and date, while allowing due reminder alerts to appear above it.
- Restore the dashboard immediately on touch or app resume.
- Display a visible stale/offline indicator without replacing cached information with an error screen.

### 11. Push notifications

- Use standards-based Web Push for task assignments and due-task notifications.
- Notifications are opt-in per adult and per device; never request browser permission on initial sign-in.
- An adult can enable or disable notification categories independently on each device.
- An adult-assigned task targets that adult's subscribed devices.
- A child-assigned task targets the linked account after promotion; until then it targets the household's adult accounts.
- An unassigned household task targets adults who opted into household alerts.
- Use planner notifications for calculated leave times and assigned tasks initially; rely on Google Calendar for ordinary event reminders to avoid duplicates.
- The kitchen wall display has notifications disabled by default.
- Children do not receive notifications until their profile is linked to an authenticated account.
- Tapping a notification opens the relevant event or task in Homebase.
- System notification and watch-mirroring settings remain authoritative; repeating audible background delivery is not guaranteed by Web Push.

## Quality requirements

- The wall dashboard should become interactive within two seconds on the target tablet after cached startup.
- Core text meets WCAG AA contrast and remains legible at the intended viewing distance.
- Primary wall controls have at least 48 by 48 CSS-pixel touch targets.
- The dashboard remains usable at the target tablet's portrait and landscape viewports, including orientation changes while the application is running.
- Orientation changes must not lose navigation position, unsaved form input, or loaded dashboard state.
- All stored timestamps use UTC plus an explicit IANA timezone where local interpretation matters.
- Recurring events and tasks behave correctly across daylight-saving changes.
- Household data is isolated at the database-policy level, not only in application code.
- Calendar OAuth tokens and other integration secrets are never exposed to the browser.
- The last successfully loaded day view is available offline.
- Cached calendar, weather, reminder, task, and checklist data remains readable offline; offline editing is not required in the MVP except that acknowledging a sounding reminder must stop it locally and queue the acknowledgement for retry.
- Important writes are idempotent and tolerate client retry.

## Later candidates

- Photo/OCR import of school notices with a review-before-save flow.
- Natural-language and voice capture.
- Recipes, ingredients, and a lightweight pantry/freezer list.
- Meal planning.
- Home Assistant controls and status.
- Rewards or streaks for children.
- Native wrappers only if browser/PWA limitations become concrete blockers.

## Initial domain model

- Household
- Authenticated account / Membership / Profile / Profile-account link
- Device session
- Calendar connection / External calendar
- Calendar-profile mapping / Synchronized event projection
- Local event profile override
- Travel-time estimate
- Task / Task recurrence / Task completion
- Checklist / Checklist item / Checklist run / Checklist completion
- Shopping item
- Note
- Weather snapshot
- Reminder / Reminder recurrence / Reminder profile assignment / Reminder acknowledgement
- Dashboard preference
- Device push subscription / Notification preference / Guardian notification routing

## Decisions still needed

1. Which exact Google calendar categories must work at launch: personal, shared family, subscribed, birthdays, holidays, school, and Workspace calendars?
2. Which weather details matter beyond current conditions and daily high/low?
3. Should a later release replace the MVP's device-local settings PIN with a household-synced PIN and recovery flow?
