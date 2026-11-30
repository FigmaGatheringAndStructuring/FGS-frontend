// Axum 백엔드와 주고받는 API.
// VITE_USE_MOCK=true 이면 백엔드 없이 가짜 데이터로 동작한다.

export type JobStatus = 'queued' | 'fetching' | 'generating' | 'done' | 'failed'

export interface Job {
  id: string
  status: JobStatus
  document_id?: string
  error?: string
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
}

const USE_MOCK = import.meta.env.VITE_USE_MOCK === 'true'

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`/api${path}`, {
    headers: { 'Content-Type': 'application/json' },
    ...init,
  })
  if (!res.ok) {
    const text = await res.text().catch(() => '')
    throw new Error(text || `요청 실패 (${res.status})`)
  }
  return res.json() as Promise<T>
}

const realApi = {
  createJob: (figmaUrl: string) =>
    request<{ job_id: string }>('/jobs', {
      method: 'POST',
      body: JSON.stringify({ figma_url: figmaUrl }),
    }),
  getJob: (id: string) => request<Job>(`/jobs/${id}`),
  listDocuments: () => request<DocumentSummary[]>('/documents'),
  getDocument: (id: string) => request<Document>(`/documents/${id}`),
  updateDocument: (id: string, markdown: string) =>
    request<Document>(`/documents/${id}`, {
      method: 'PUT',
      body: JSON.stringify({ markdown }),
    }),
}

// ---------------- mock ----------------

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

const mockDocs = new Map<string, Document>()
const mockJobs = new Map<string, { created: number; url: string; docId?: string }>()
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
const now = () => new Date().toISOString()

const mockApi: typeof realApi = {
  async createJob(figmaUrl) {
    await sleep(200)
    const id = crypto.randomUUID()
    mockJobs.set(id, { created: Date.now(), url: figmaUrl })
    return { job_id: id }
  },
  async getJob(id) {
    await sleep(150)
    const job = mockJobs.get(id)
    if (!job) throw new Error('작업을 찾을 수 없습니다')
    const elapsed = Date.now() - job.created
    if (elapsed < 1500) return { id, status: 'fetching' }
    if (elapsed < 4000) return { id, status: 'generating' }
    if (!job.docId) {
      const docId = crypto.randomUUID()
      mockDocs.set(docId, {
        id: docId,
        title: '스터디 매칭 앱 기획',
        figma_url: job.url,
        markdown: SAMPLE_MARKDOWN,
        created_at: now(),
        updated_at: now(),
      })
      job.docId = docId
    }
    return { id, status: 'done', document_id: job.docId }
  },
  async listDocuments() {
    await sleep(100)
    return [...mockDocs.values()]
      .map(({ markdown: _markdown, ...rest }) => rest)
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
  },
  async getDocument(id) {
    await sleep(100)
    const doc = mockDocs.get(id)
    if (!doc) throw new Error('문서를 찾을 수 없습니다')
    return { ...doc }
  },
  async updateDocument(id, markdown) {
    await sleep(200)
    const doc = mockDocs.get(id)
    if (!doc) throw new Error('문서를 찾을 수 없습니다')
    doc.markdown = markdown
    doc.updated_at = now()
    return { ...doc }
  },
}

export const api = USE_MOCK ? mockApi : realApi

// figma.com/file|design|board/{key}/... 형식인지 확인
export function isFigmaUrl(url: string): boolean {
  return /^https:\/\/(www\.)?figma\.com\/(file|design|board)\/[A-Za-z0-9]+/.test(url.trim())
}
