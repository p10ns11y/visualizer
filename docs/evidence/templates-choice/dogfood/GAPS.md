Dogfood run on this build at 1280x800: Web app, Users, Records, A page; click the action part on Editing; move Records; Start to Done; Download.

- Clicking the "Add a record" action selects it and opens no page (0 pages). The handoff carries `content` as the only place and no page.
- Gap: the handoff names part ids (`content`) but not the parts or the base they came from. A receiving agent cannot see that the frame was the boilerplate with navigation, records and an action. This is spec Q3 (parts as data) and Q2 (template use), in the next PR.
- Gap: the activity strip still says "answered webApp", a raw id. Not one of the seven findings; left for its own fix.
- Gap: at 1280 the Asking frame leaves a tall empty area under three parts. The board is the P2 canvas redesign.
