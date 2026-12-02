# Ring & Balls prototype task

## Game design

- Build a bright, minimalist HTML/Three.js game around a soft, translucent, iridescent ring at the center. Use the pink, mint, peach, sky-blue, and violet concepts in `design-concepts/blender/` as visual references.
- Use smooth satin and short-fur balls, with occasional felt tennis and paneled soccer balls. Every ball stays rigid and round. The ring stretches and recoils.
- Start with a **1 cm** ball and a ring thickness of **240%**. Each successive ball has **10%** more diameter than the previous ball. Keep the thickness and starting diameter sliders in Debug.
- The player pushes down with swipes or downward mouse drags. Larger balls require more effort. The ring resists before the ball's widest point and helps push it through afterward.
- Show the largest cleared diameter as the current score in cm, both as a softly blurred background numeral and beneath the slightly blurred **Swipe down** cue. Keep the bright best score at the top left and save it across reloads.

## V2 input and release

A downward swipe or drag gives the whole chain an immediate impulse based on distance and speed. Down Arrow delivers a repeatable downward impulse, and Up Arrow applies an upward impulse before release. Closely timed pushes build momentum. A weak isolated push can recoil into the gap. Larger diameters have more inertia. The ring assists the release when the ball’s center crosses its plane, and the score advances when the ball clears.

Diameter milestones unlock permanent ring styles. Swipe sideways before the first clear to select one. Score still measures diameter in centimeters. Late-game inertia and ring resistance approach a ceiling so repeated pushes remain effective.

V2 ends when the Sun clears. The required planets appear in ascending equatorial diameter. Displayed diameter advances in larger steps on power-up clears, while visual size and spacing use their own scale. The 811-ball course targets roughly 15 minutes at one standard swipe every 400 ms. The Sun takes about a minute at that cadence. Only sustained stretch near the equator consumes the 3–60 second intensity allowance. Repeated pushes sustain pressure until input pauses.

## Open tasks

- [ ] Replace the current one-ball-at-a-time movement with a single connected vertical chain. The invisible links should transmit each swipe, the ring's resistance, and its spring recoil to the balls above and below the contact point. Cleared balls should remain connected and descend with the chain. The current movement reads as independent balls taking turns.
- [ ] Reduce the ring's visible diameter. It still looks too large at the start even though the opening is nominally the same size as the first ball. Check the inner clearance and the outer silhouette separately with the default 1 cm ball and 240% thickness. The first ball should look like a close fit while the ring retains its thick, bubbly material.
