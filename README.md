# Training week form

A static Telegram Mini App page for reviewing a week of training before it is
sent to a watch calendar. The page holds no data: the plan arrives in the URL
fragment (`#...`, never sent to this server) and edits go back through
Telegram's `WebApp.sendData`. A strict Content-Security-Policy allows nothing
but this site and Telegram's script.

`exercises.json` is the public Garmin Connect strength-exercise catalog, used for search.
