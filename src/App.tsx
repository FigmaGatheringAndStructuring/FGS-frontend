import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { api, isFigmaUrl, type Document, type DocumentSummary, type Job } from './api'
import DocEditor from './DocEditor'
import './App.css'

const STATUS_TEXT: Record<Job['status'], string> = {
  queued: '대기 중',
  fetching: '피그마에서 보드를 가져오는 중',
  generating: 'AI가 문서를 작성하는 중',
  done: '완료',
  failed: '실패',
}

const POLL_MS = 1500

export default function App() {
  const [url, setUrl] = useState('')
  const [job, setJob] = useState<Job | null>(null)
  const [docs, setDocs] = useState<DocumentSummary[]>([])
  const [doc, setDoc] = useState<Document | null>(null)
  const [draft, setDraft] = useState('')
  // 마지막으로 저장된 내용 (에디터가 처음 정리한 형태 기준)
  const [baseline, setBaseline] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const dirty = doc !== null && draft !== baseline
  const running = job !== null && job.status !== 'done' && job.status !== 'failed'

  const refreshDocs = useCallback(() => {
    api.listDocuments().then(setDocs).catch((e: Error) => setError(e.message))
  }, [])

  useEffect(refreshDocs, [refreshDocs])

  const openDocument = useCallback(
    async (id: string) => {
      if (dirty && !confirm('저장하지 않은 수정 내용이 있습니다. 다른 문서를 열까요?')) return
      try {
        const d = await api.getDocument(id)
        setDoc(d)
        setDraft(d.markdown)
        setBaseline(d.markdown)
      } catch (e) {
        setError((e as Error).message)
      }
    },
    [dirty],
  )

  // 작업 상태 polling
  const jobId = job?.id
  useEffect(() => {
    if (!jobId || !running) return
    const timer = setInterval(async () => {
      try {
        const j = await api.getJob(jobId)
        setJob(j)
        if (j.status === 'done' && j.document_id) {
          refreshDocs()
          const d = await api.getDocument(j.document_id)
          setDoc(d)
          setDraft(d.markdown)
          setBaseline(d.markdown)
        }
        if (j.status === 'failed') setError(j.error ?? '문서 생성에 실패했습니다')
      } catch (e) {
        setError((e as Error).message)
      }
    }, POLL_MS)
    return () => clearInterval(timer)
  }, [jobId, running, refreshDocs])

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setError(null)
    if (!isFigmaUrl(url)) {
      setError('피그마 파일 URL을 입력해 주세요. (예: https://www.figma.com/board/...)')
      return
    }
    if (dirty && !confirm('저장하지 않은 수정 내용이 있습니다. 새 문서를 만들까요?')) return
    try {
      const { job_id } = await api.createJob(url.trim())
      setJob({ id: job_id, status: 'queued' })
    } catch (e) {
      setError((e as Error).message)
    }
  }

  const save = useCallback(async () => {
    if (!doc || !dirty || saving) return
    setSaving(true)
    try {
      const updated = await api.updateDocument(doc.id, draft)
      setDoc(updated)
      setBaseline(updated.markdown)
      refreshDocs()
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setSaving(false)
    }
  }, [doc, dirty, saving, draft, refreshDocs])

  // Ctrl+S 저장, 저장 안 하고 나가면 경고
  const saveRef = useRef(save)
  useEffect(() => {
    saveRef.current = save
  }, [save])
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 's') {
        e.preventDefault()
        saveRef.current()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
  useEffect(() => {
    if (!dirty) return
    const onBeforeUnload = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', onBeforeUnload)
    return () => window.removeEventListener('beforeunload', onBeforeUnload)
  }, [dirty])

  function download() {
    if (!doc) return
    const blob = new Blob([draft], { type: 'text/markdown;charset=utf-8' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `${doc.title || 'document'}.md`
    a.click()
    URL.revokeObjectURL(a.href)
  }

  return (
    <div className="layout">
      <aside className="sidebar">
        <h1 className="logo">MoEMoE뀽</h1>
        <h2 className="sidebar-title">이전 문서</h2>
        {docs.length === 0 ? (
          <p className="empty">아직 만든 문서가 없습니다.</p>
        ) : (
          <ul className="doc-list">
            {docs.map((d) => (
              <li key={d.id}>
                <button
                  className={d.id === doc?.id ? 'doc-item active' : 'doc-item'}
                  onClick={() => openDocument(d.id)}
                >
                  <span className="doc-item-title">{d.title}</span>
                  <span className="doc-item-date">
                    {new Date(d.updated_at).toLocaleString('ko-KR')}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </aside>

      <main className="main">
        <form className="url-form" onSubmit={handleSubmit}>
          <input
            type="url"
            placeholder="피그마 파일 URL을 붙여 넣으세요"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            disabled={running}
          />
          <button type="submit" disabled={running || url.trim() === ''}>
            {running ? '생성 중…' : '문서 만들기'}
          </button>
        </form>

        {job && running && (
          <div className="status">
            <span className="spinner" aria-hidden />
            {STATUS_TEXT[job.status]}
          </div>
        )}
        {error && (
          <div className="error" role="alert">
            {error}
            <button className="link" onClick={() => setError(null)}>
              닫기
            </button>
          </div>
        )}

        {doc ? (
          <section className="doc">
            <header className="doc-header">
              <div>
                <h2 className="doc-title">{doc.title}</h2>
                <a className="doc-source" href={doc.figma_url} target="_blank" rel="noreferrer">
                  원본 피그마 보드 열기
                </a>
              </div>
              <div className="doc-actions">
                <span className="save-state">
                  {saving ? '저장 중…' : dirty ? '수정됨' : '저장됨'}
                </span>
                <button onClick={save} disabled={!dirty || saving}>
                  저장
                </button>
                <button className="secondary" onClick={download}>
                  .md 다운로드
                </button>
              </div>
            </header>
            <DocEditor
              key={doc.id}
              initialMarkdown={doc.markdown}
              onChange={(md, isInitialNormalize) => {
                setDraft(md)
                if (isInitialNormalize) setBaseline(md)
              }}
            />
          </section>
        ) : (
          !running && (
            <div className="placeholder">
              피그마 URL을 입력하면 AI가 기획 문서를 만들어 줍니다.
              <br />
              만들어진 문서는 여기에서 바로 고칠 수 있습니다.
            </div>
          )
        )}
      </main>
    </div>
  )
}
