# Cecil Brain

Cecil Brain is a futuristic web MVP for visual knowledge navigation.
The UI treats notes, files, images, repositories and concepts as a 3D digital brain graph.

## MVP Features

- Interactive 3D graph canvas
- Mouse rotation, zoom and node click focus
- Camera hand tracking with virtual cursor and gesture controls
- Node detail side panel with tags and connected nodes
- Mock graph dataset with realistic product entities
- Architecture ready for FastAPI + PostgreSQL + pgvector + RAG

## Stack

- Next.js (App Router) + TypeScript
- Tailwind CSS (v4)
- react-force-graph-3d + Three.js

## Project Structure

```text
cecil-brain/
	backend/
		app/
			api/
			main.py
		README.md
	src/
		app/
			globals.css
			layout.tsx
			page.tsx
		components/
			brain/
				brain-graph-3d.tsx
				node-details-panel.tsx
		data/
			mock-graph.ts
		lib/
			node-type-theme.ts
		types/
			brain.ts
```

## Run Locally

1. Install dependencies

```bash
npm install
```

2. Start development server

```bash
npm run dev
```

3. Open

```text
http://localhost:3000
```

## Interaction Guide

- Drag mouse to rotate graph
- Mouse wheel to zoom in/out
- Click node to focus and inspect details on the right panel

### Hand Tracking Gestures (MediaPipe)

- Open hand movement: moves virtual cursor
- Thumb + index pinch: select node
- Two fingers open (index + middle): zoom in/out
- Closed hand: drag/rotate graph

If camera permission is denied or unavailable, mouse control remains active as fallback.

## Roadmap for Backend and AI

1. FastAPI service

- Create endpoints: `GET /graph`, `POST /nodes`, `POST /links`, `POST /upload`
- Add Pydantic schemas mirrored from `src/types/brain.ts`

2. PostgreSQL + pgvector

- Create `nodes`, `links`, `tags`, `documents`, `embeddings` tables
- Add vector indexes and semantic nearest-neighbor query path

3. RAG pipeline

- File chunking + metadata extraction
- Embedding generation and storage in pgvector
- Retrieval + prompt assembly endpoint

4. Gesture controls with MediaPipe Hands

- Add camera stream and hand landmark tracking
- Map gestures to graph camera controls (rotate, zoom, select)

## Notes

- This MVP intentionally runs without a real database.
- Data is currently sourced from `src/data/mock-graph.ts`.
