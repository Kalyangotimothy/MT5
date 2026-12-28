# Practice Terminal

A React Native app for studying how a mobile trading interface works. It has quotes, a candlestick chart, order entry, open positions, history and settings, all running on a market the app invents.

**Nothing in it is real.** There is no broker, no server and no real price. A "PRACTICE" label stays on screen on every page.

This is an independent study project. It is not affiliated with or endorsed by MetaQuotes or any broker. The code, name and icons were made for this app.

## Run it

You need Node 22.13 or newer.

```sh
npm install
npm start          # then scan the code with Expo Go, or press i, a or w
```

`npx expo run:ios` builds the app natively on a Mac with Xcode, and `npx expo run:android` does the same with Android Studio. Change the placeholder identifiers `com.example.practiceterminal` in `app.json` before installing on your own device.

```sh
npm test
npm run typecheck
```

## What the simulation does

- Seven symbols move once a second in a random walk sized to a typical daily move. They do not follow the real markets.
- Every timeframe is built from one series, so the charts agree with each other.
- Market orders fill at the shown bid or ask. Limit and stop orders wait for their price. Stop loss and take profit close a position.
- Leverage is 1:100. Below a 50% margin level, positions close starting with the largest loss.
- There is no swap or commission.
- The account, settings and last prices are saved on the phone. The market stands still while the app is closed, and candles from before the last launch are invented again around the saved price.

## Where things are

| Path | What it holds |
| --- | --- |
| `packages/engine` | The market, account rules, indicators and number formats, with no React, and their tests |
| `src/state` | The app's state, the one-second tick, and saving |
| `src/screens` | One file per page |
| `src/ui` | The chart, icons and shared parts |
| `__tests__` | A run through the whole app, and saved accounts |

## The engine

`packages/engine` is a separate package so that a server can use the same trading rules as the app. Two things to know before changing it:

- **Amounts are whole numbers:** prices in points (the last decimal place), volumes in hundredths of a lot, and money in cents. Only `format.ts` turns them into decimals.
- **Every change is an event:** each action returns the new account and the events that led to it. `applyEvent` is the only place an open account changes, so saving the events is enough to rebuild it.
