// FGS-backend(Axum)와 연동.
//
// 백엔드 API: GET /api/ai/generate?url=<피그마 URL>  (렌더 배율은 백엔드가 보드 크기에 맞춰 자동으로 정함)
//   → 피그마 조회 + 렌더 후, AI 서버의 SSE 스트림(text/event-stream)을 그대로 중계한다.
//      event: start  data: {"model": "..."}
//      event: token  data: {"text": "..."}        (여러 번, 생성되는 글자)
//      event: done   data: { markdown, filtered_elements, model, usage }   ← 최종본
//      event: error  data: {"error": "..."}
//      : ping                                     (연결 유지용, 무시)
//   스트림 시작 전 오류(피그마 링크 등)는 일반 JSON { error: "..." } + 4xx/5xx.
//   예전 백엔드처럼 JSON 한 번에 오는 응답도 처리한다.
//
// 백엔드에 문서 저장(DB)이 아직 없으므로 만든 문서는 이 브라우저(localStorage)에 저장한다.
//
// 환경 변수
//   VITE_API_BASE_URL  백엔드 주소 (예: https://api.example.com). 비우면 같은 출처의 /api (개발 중 Vite 프록시)
//   VITE_USE_MOCK      true면 백엔드 없이 가짜 응답

import { readSse } from './sse'

export interface Usage {
  prompt_tokens: number
  output_tokens: number
  elapsed_ms: number
}

export interface GenerateResult {
  markdown: string
  filtered_elements: string[]
  model: string
  usage: Usage
}

export interface DocumentSummary {
  id: string
  title: string
  figma_url: string
  created_at: string
  updated_at: string
}

export interface Document extends DocumentSummary {
  markdown: string
  model?: string
  usage?: Usage
}

const USE_MOCK = import.meta.env.VITE_USE_MOCK === 'true'
const API_BASE = (import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/+$/, '')

// ---------------- 생성 ----------------

export interface StreamHandlers {
  /** AI가 모델을 준비하고 생성을 시작함 */
  onStart?: (model: string) => void
  /** 새로 생성된 글자 조각 */
  onToken?: (text: string) => void
}

/** SSE 본문을 읽어 done의 최종 결과를 돌려준다. */
export async function readGenerateStream(
  body: ReadableStream<Uint8Array>,
  handlers: StreamHandlers = {},
): Promise<GenerateResult> {
  for await (const { event, data } of readSse(body)) {
    let payload: unknown
    try {
      payload = JSON.parse(data)
    } catch {
      continue // 형식이 깨진 이벤트는 무시
    }
    switch (event) {
      case 'start':
        handlers.onStart?.((payload as { model?: string }).model ?? '')
        break
      case 'token':
        handlers.onToken?.((payload as { text?: string }).text ?? '')
        break
      case 'done':
        return payload as GenerateResult
      case 'error':
        throw new Error((payload as { error?: string }).error || 'AI 서버에서 오류가 발생했습니다.')
    }
  }
  throw new Error('문서를 받는 도중 연결이 끊겼습니다. 다시 시도해 주세요.')
}

async function generateRemote(
  figmaUrl: string,
  signal?: AbortSignal,
  handlers: StreamHandlers = {},
): Promise<GenerateResult> {
  const params = new URLSearchParams({ url: figmaUrl })
  let res: Response
  try {
    res = await fetch(`${API_BASE}/api/ai/generate?${params}`, {
      signal,
      headers: { Accept: 'text/event-stream, application/json' },
    })
  } catch (e) {
    if ((e as Error).name === 'AbortError') throw e
    throw new Error('서버에 연결할 수 없습니다. 백엔드 주소와 CORS 설정을 확인하세요.')
  }

  if (!res.ok) {
    const text = await res.text().catch(() => '')
    let message = text
    try {
      message = (JSON.parse(text) as { error?: string }).error ?? text
    } catch {
      // JSON이 아니면 본문 그대로
    }
    if (res.status === 524 || res.status === 504) {
      message = '생성 시간이 너무 길어 연결이 끊겼습니다. 보드를 작게 나누거나 렌더 배율을 낮춰 보세요.'
    }
    throw new Error(message || `요청 실패 (${res.status})`)
  }

  const contentType = res.headers.get('content-type') ?? ''
  if (contentType.includes('text/event-stream') && res.body) {
    try {
      return await readGenerateStream(res.body, handlers)
    } catch (e) {
      if ((e as Error).name === 'AbortError') throw e
      if (e instanceof TypeError) {
        // 스트림 도중 네트워크가 끊긴 경우 (fetch가 TypeError를 던짐)
        throw new Error('문서를 받는 도중 연결이 끊겼습니다. 다시 시도해 주세요.')
      }
      throw e
    }
  }
  return (await res.json()) as GenerateResult
}

const SAMPLE_MARKDOWN = `# 스터디 매칭 앱 기획

## 개요
같은 과목을 공부하는 학생끼리 스터디 그룹을 찾고 만들 수 있는 모바일 앱이다.

## 주요 기능
- **소셜 로그인**: 카카오, 구글 계정으로 가입
- **스터디 검색**: 과목, 지역, 시간대로 필터링
- **그룹 채팅**: 스터디원끼리 실시간 대화

## 요구사항
| 항목 | 내용 |
| --- | --- |
| 최대 인원 | 그룹당 8명 |
| 알림 | 새 메시지, 일정 변경 시 푸시 알림 |

## 화면 흐름
1. 로그인
2. 홈 (추천 스터디)
3. 스터디 상세 → 참여 신청

## 미정 사항
- 유료 기능 도입 여부
`

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    if (signal?.aborted) return reject(new DOMException('aborted', 'AbortError'))
    const timer = setTimeout(resolve, ms)
    signal?.addEventListener('abort', () => {
      clearTimeout(timer)
      reject(new DOMException('aborted', 'AbortError'))
    })
  })
}

async function generateMock(
  _figmaUrl: string,
  signal?: AbortSignal,
  handlers: StreamHandlers = {},
): Promise<GenerateResult> {
  await sleep(1500, signal)
  handlers.onStart?.('mock')
  for (const piece of SAMPLE_MARKDOWN.match(/[\s\S]{1,6}/g) ?? []) {
    await sleep(25, signal)
    handlers.onToken?.(piece)
  }
  return {
    markdown: SAMPLE_MARKDOWN,
    filtered_elements: [],
    model: 'mock',
    usage: { prompt_tokens: 0, output_tokens: 0, elapsed_ms: 3000 },
  }
}

export const generate = USE_MOCK ? generateMock : generateRemote

// ---------------- 문서 저장 (브라우저) ----------------

const STORE_KEY = 'fgs.documents.v1'

function readAll(): Document[] {
  try {
    const raw = localStorage.getItem(STORE_KEY)
    return raw ? (JSON.parse(raw) as Document[]) : []
  } catch {
    return []
  }
}

function writeAll(docs: Document[]): void {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(docs))
  } catch {
    throw new Error('브라우저 저장 공간에 저장하지 못했습니다.')
  }
}

const now = () => new Date().toISOString()

function newId(): string {
  try {
    return crypto.randomUUID()
  } catch {
    return `${Date.now()}-${Math.random().toString(36).slice(2)}`
  }
}

/** Markdown 첫 '# 제목'을 문서 제목으로 쓴다. */
export function titleFromMarkdown(markdown: string): string {
  const m = markdown.match(/^#\s+(.+)$/m)
  return m ? m[1].trim() : '제목 없는 문서'
}

export const documents = {
  list(): DocumentSummary[] {
    return readAll()
      .map(({ markdown: _m, model: _model, usage: _u, ...rest }) => rest)
      .sort((a, b) => b.updated_at.localeCompare(a.updated_at))
  },
  get(id: string): Document | null {
    return readAll().find((d) => d.id === id) ?? null
  },
  create(figmaUrl: string, result: GenerateResult): Document {
    const doc: Document = {
      id: newId(),
      title: titleFromMarkdown(result.markdown),
      figma_url: figmaUrl,
      markdown: result.markdown,
      model: result.model,
      usage: result.usage,
      created_at: now(),
      updated_at: now(),
    }
    writeAll([doc, ...readAll()])
    return doc
  },
  update(id: string, markdown: string): Document {
    const docs = readAll()
    const doc = docs.find((d) => d.id === id)
    if (!doc) throw new Error('문서를 찾을 수 없습니다')
    doc.markdown = markdown
    doc.title = titleFromMarkdown(markdown)
    doc.updated_at = now()
    writeAll(docs)
    return { ...doc }
  },
  remove(id: string): void {
    writeAll(readAll().filter((d) => d.id !== id))
  },
}

// figma.com/file|design|board|proto|slides/{key}/... 형식인지 확인 (백엔드 FigmaLink::parse와 같은 종류)
export function isFigmaUrl(url: string): boolean {
  return /^https:\/\/([\w-]+\.)?figma\.com\/(file|design|board|proto|slides)\/[A-Za-z0-9]+/.test(url.trim())
}
