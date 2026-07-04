# Flight Prayer Planner

A Node.js web application that helps Muslim travelers determine how to handle the five daily Islamic prayers during a flight.

## Features

- Search by flight code (AviationStack API) or manual flight entry
- Calculates prayer times at both departure and arrival airports using the [`adhan`](https://github.com/batoulapps/adhan-js) library
- Prayer analysis engine recommends whether to pray before departure, after arrival, during the flight, or combine prayers (Jam')
- Visual flight timeline with prayer markers
- Approximate Qibla direction for prayers during the flight
- Built-in database of 100+ major world airports with coordinates and IANA timezones
- Supports multiple calculation methods (MWL, ISNA, Makkah, Karachi, etc.)

## Setup

1. Install dependencies:

```bash
npm install
```

2. Copy the example environment file and optionally add your AviationStack API key:

```bash
cp .env.example .env
```

3. Start the server:

```bash
npm start
```

4. Open [http://localhost:3000](http://localhost:3000) in your browser.

## Environment Variables

- `AVIATIONSTACK_API_KEY` — Your [AviationStack](https://aviationstack.com/) API access key. If not provided, the app works fully in manual mode.
- `PORT` — Optional port override (default: 3000).

## API Endpoints

- `GET /api/flight/:flightCode` — Look up flight info by IATA flight code.
- `POST /api/manual-flight` — Accept manual flight details.
- `POST /api/prayer-analysis` — Run prayer analysis for a flight.

## Testing

```bash
npm test
```

## Notes

- All times are formatted in each airport's local IANA timezone.
- The app defaults to the Muslim World League calculation method, but picks Makkah for Saudi airports and ISNA for North American airports when using Auto.
