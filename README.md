# Smart Dashboard Generator

Smart Dashboard Generator is a web application for exploring CSV data. Upload a file to see automatically detected column types, calculated metrics, visualizations, and a preview of the records.

## Features

- Upload CSV files by browsing or dragging and dropping.
- Detect numeric, date, categorical, text, and identifier columns.
- Calculate relevant KPIs from the uploaded records.
- Generate responsive charts based on the available data.
- Preview the first 10 records in a dynamically generated table.
- Request business insights and ask natural-language questions with Google Gemini.
- Calculate question results in JavaScript using the original CSV records.
- Fall back to supported local question calculations when Gemini is unavailable.
- Remove a dataset and upload another at any time.

## Technology

- React and JavaScript
- Vite
- PapaParse
- Recharts
- Node.js and Express
- Google GenAI JavaScript SDK (`@google/genai`)

## Requirements

- Node.js 20.12 or later
- npm
- A Google Gemini API key for AI-generated insights and question interpretation

## Setup

Install the project dependencies:

```bash
npm install
```

Create a `.env` file in the project root:

```env
GEMINI_API_KEY=your_gemini_api_key_here
GEMINI_MODEL=gemini-3.8-flash
PORT=3001
```

`GEMINI_MODEL` and `PORT` are optional; the backend defaults to `gemini-3.8-flash` and port `3001`. Keep `.env` private. It is excluded by `.gitignore`, and the API key is read by the backend rather than frontend code.

## Run the application

Start the backend and frontend in separate terminals from the project directory.

Terminal 1 — backend:

```bash
npm run server
```

Terminal 2 — frontend:

```bash
npm run dev
```

Open the local URL printed by Vite, usually `http://localhost:5173`.

To create a production build:

```bash
npm run build
```

## Using the dashboard

1. Upload a `.csv` file.
2. Review the detected columns, KPIs, charts, and data preview.
3. Generate business insights or ask a question using the displayed column names.
4. Remove the current dataset to start again with another file.

CSV parsing, dashboard calculations, and question-result calculations run in the browser. The AI backend receives a calculated dataset summary for interpretation; it does not receive the complete CSV. If Gemini is unavailable, supported questions can still be calculated locally. Local fallback supports a limited set of operations and works best when the question uses exact column names.

## Backend endpoints

- `GET /api/health` — reports backend and Gemini configuration status.
- `POST /api/insights` — generates insights from calculated dataset information.
- `POST /api/ask` — interprets a question and returns a validated operation for the frontend to calculate.

