# MoEMoE뀽 프론트엔드

React + TypeScript + Vite. 생성된 문서는 MDXEditor(WYSIWYG)로 보여 주고 바로 고칠 수 있다.

## 실행

```bash
npm install
npm run dev
```

`.env.development`의 `VITE_USE_MOCK=true`이면 백엔드 없이 가짜 데이터로 동작한다.
Axum과 붙일 때는 `false`로 바꾸면 `/api` 요청이 `http://localhost:3000`으로 프록시된다 (`vite.config.ts`).

## 백엔드(Axum)가 맞춰야 할 API

| 메서드 | 경로 | 요청 | 응답 |
|---|---|---|---|
| POST | `/api/jobs` | `{ "figma_url": string }` | `{ "job_id": string }` |
| GET | `/api/jobs/{id}` | - | `{ "id", "status", "document_id"?, "error"? }` |
| GET | `/api/documents` | - | `[{ "id", "title", "figma_url", "created_at", "updated_at" }]` |
| GET | `/api/documents/{id}` | - | 위 필드 + `"markdown": string` |
| PUT | `/api/documents/{id}` | `{ "markdown": string }` | 수정된 문서 (GET과 같은 형식) |

- `status`: `queued` → `fetching`(피그마에서 가져오는 중) → `generating`(AI 생성 중) → `done` 또는 `failed`
- 프론트엔드는 작업이 끝날 때까지 1.5초마다 `GET /api/jobs/{id}`를 호출한다.
- 날짜는 ISO 8601 문자열 (`2026-11-16T10:00:00Z`).

## 파일

- `src/api.ts` — API 호출과 mock
- `src/App.tsx` — URL 입력, 진행 상태, 이전 문서 목록, 저장·다운로드
- `src/DocEditor.tsx` — WYSIWYG 에디터 (MDXEditor)
