# Direction for 440: compact header, wider chat (added 2026-12-29)

Source: user request made while 440 was running. Adds item 7 to the task; items 1 to 6 are unchanged.
The task file is not edited, so give this file with the task file to every agent (builder, test, reviewer).

## 7. Compact header, wider chat

Manager page only, renderer only. User's words: "I would like the header of the sidebar to be thinner so the
chat can be taller and display more content. There could be less padding left and right too in the chat so the
messages can be wider and display more".

- Header: one compact row, small vertical padding, normal-size title instead of the large one. The label, title,
  project, state and "Open in herdr" button share that row; a long title or project is cut with an ellipsis and
  readable in full on hover. A session manager's task lines take at most one extra small line, cut the same way,
  full text on hover.
- Chat: small side padding, and the narrow centred column is widened to use the window: at most a generous cap
  (about 72rem) so lines stay readable on a very wide screen. Messages use that width.
- The header, notices, blocked section, answer options and reply box keep the same left and right edges as the chat.

## Added acceptance criteria

- The header takes one row (two with task lines) and is clearly shorter than before; every fact it showed is still
  shown or readable on hover, and the "Open in herdr" button and its error message still work
- The chat's side padding is smaller and its column wider than before, with header, notices, options and reply box
  aligned to it
- In a narrow window nothing overlaps or scrolls sideways, except code blocks and the screen view, which scroll
  inside themselves
- The managers-rail skill states the new layout where it describes the old one
- The done report's hand checks include the header and message width in a wide and a narrow window
