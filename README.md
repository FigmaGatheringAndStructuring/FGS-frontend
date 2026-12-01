# MoEMoE뀽 프론트엔드

React + TypeScript + Vite. 피그마 URL을 넣으면 FGS-backend를 거쳐 AI가 만든 기획 문서를 받아
MDXEditor(WYSIWYG)로 보여 주고 바로 고칠 수 있다.

## 실행

```bash
npm install
npm run dev        # 실제 백엔드 연동 (/api → http://127.0.0.1:8000 프록시)
npm run dev:mock   # 백엔드 없이 가짜 응답
```

다른 주소의 백엔드에 붙이려면 `.env.development.local`에 `DEV_BACKEND_URL=http://...`를 넣는다.

## 사용하는 백엔드 API

| 메서드 | 경로 | 설명 |
|---|---|---|
| GET | `/api/ai/generate?url=<피그마 URL>` | 피그마 조회 + 렌더 + AI 생성 (동기, 수십 초). 렌더 배율은 백엔드가 자동으로 정함 |

- 응답은 SSE(`text/event-stream`) 스트림이다. `start` → `token`(여러 번) → `done`(최종 결과) 또는 `error`.
  `src/sse.ts`가 조각난 바이트를 이어 붙여 이벤트로 읽고, 생성 중에는 글자를 실시간으로 미리보기에 보여 준다.
  `done`의 결과: `{ "markdown", "filtered_elements", "model", "usage": { "prompt_tokens", "output_tokens", "elapsed_ms" } }`
  (JSON 한 번에 오는 예전 응답도 처리한다)
- 실패: `{ "error": "..." }`
- 백엔드에 문서 저장 기능(DB)이 아직 없어서, 만든 문서와 수정본은 **브라우저 localStorage**에 저장한다
  (`src/api.ts`의 `documents`). 백엔드에 문서 API가 생기면 이 부분만 바꾸면 된다.

## 배포 (Vercel)

Vercel 프로젝트 Settings → Environment Variables:

| 이름 | 값 |
|---|---|
| `VITE_API_BASE_URL` | 백엔드 주소, 예: `https://api.example.com` (끝에 `/` 없이, **https 필수**) |
| `VITE_USE_MOCK` | `false` |

빌드 명령 `npm run build`, 출력 폴더 `dist` (Vite 기본값이라 Vercel이 자동 인식).

백엔드 쪽에서 필요한 것:

- **CORS**: Vercel 주소(`https://<프로젝트>.vercel.app`)에서 오는 요청을 허용해야 한다.
- **HTTPS**: Vercel 페이지는 https라서 http 백엔드는 브라우저가 막는다 (mixed content).
- **시간 제한**: 생성이 1분 넘게 걸릴 수 있으므로 백엔드 앞단(리버스 프록시, Cloudflare 등)의 타임아웃을 넉넉히.

## 파일

- `src/api.ts` — 백엔드 호출(스트리밍), mock, 문서 저장(localStorage)
- `src/sse.ts` — fetch 응답의 SSE 파서
- `src/App.tsx` — URL 입력, 진행 시간·취소, 이전 문서 목록, 저장·삭제·다운로드
- `src/DocEditor.tsx` — WYSIWYG 에디터 (MDXEditor)
