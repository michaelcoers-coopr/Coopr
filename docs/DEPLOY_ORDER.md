# Deploy order for install tokens

Do not deploy from this note. It only records the order.

Build 14 phones send no install token. After the server requires a token for live model and WeatherKit calls, those phones keep playing: the caddie stays on sample answers, and weather uses cache or the station fallback.

Ship in this order:

1. Ship the app build that performs the install handshake and refreshes the token.
2. Then deploy the server that requires the token for paid calls.

If the server goes first, Build 14 stays on sample answers until the new app is installed. No paid call is opened to a tokenless client.
