import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { documents, generate, isFigmaUrl, type Document, type DocumentSummary } from './api'
import DocEditor from './DocEditor'
import './App.css'

export default function App() {
  const [url, setUrl] = useState('')
  const [docs, setDocs] = useState<DocumentSummary[]>(() => documents.list())
  const [doc, setDoc] = useState<Document | null>(null)
  const [draft, setDraft] = useState('')
  // 마지막으로 저장된 내용 (에디터가 처음 정리한 형태 기준)
  const [baseline, setBaseline] = useState('')
  const [error, setError] = useState<string | null>(null)

  // 생성 진행 상태
  const [startedAt, setStartedAt] = useState<number | null>(null)
  const [elapsed, setElapsed] = useState(0)
  const [aiStarted, setAiStarted] = useState(false) // start 이벤트를 받았는지
  const [streamText, setStreamText] = useState('') // 지금까지 받은 글자
  const abortRef = useRef<AbortController | null>(null)
  const previewRef = useRef<HTMLPreElement | null>(null)
  const generating = startedAt !== null

  // 새 글자가 오면 미리보기를 맨 아래로
  useEffect(() => {
    const el = previewRef.current
    if (el) el.scrollTop = el.scrollHeight
  }, [streamText])

  const phase = !aiStarted
    ? '피그마 보드를 가져와 AI에게 보내는 중'
    : streamText === ''
      ? 'AI가 보드를 읽는 중'
      : 'AI가 문서를 작성하는 중'

  const dirty = doc !== null && draft !== baseline

  const refreshDocs = useCallback(() => setDocs(documents.list()), [])

  const showDocument = useCallback((d: Document) => {
    setDoc(d)
    setDraft(d.markdown)
    setBaseline(d.markdown)
  }, [])

  function openDocument(id: string) {
    if (id === doc?.id) return
    if (dirty && !confirm('저장하지 않은 수정 내용이 있습니다. 다른 문서를 열까요?')) return
    const d = documents.get(id)
    if (d) showDocument(d)
    else {
      setError('문서를 찾을 수 없습니다')
      refreshDocs()
    }
  }

  function deleteDocument(id: string, title: string) {
    if (!confirm(`'${title}' 문서를 삭제할까요?`)) return
    documents.remove(id)
    if (doc?.id === id) {
      setDoc(null)
      setDraft('')
      setBaseline('')
    }
    refreshDocs()
  }

  // 경과 시간 표시
  useEffect(() => {
    if (startedAt === null) return
    const timer = setInterval(() => setElapsed(Math.floor((Date.now() - startedAt) / 1000)), 1000)
    return () => clearInterval(timer)
  }, [startedAt])

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setError(null)
    const figmaUrl = url.trim()
    if (!isFigmaUrl(figmaUrl)) {
      setError('피그마 파일 URL을 입력해 주세요. (예: https://www.figma.com/board/...)')
      return
    }
    if (dirty && !confirm('저장하지 않은 수정 내용이 있습니다. 새 문서를 만들까요?')) return

    const controller = new AbortController()
    abortRef.current = controller
    setElapsed(0)
    setAiStarted(false)
    setStreamText('')
    setStartedAt(Date.now())
    try {
      const result = await generate(figmaUrl, controller.signal, {
        onStart: () => setAiStarted(true),
        onToken: (text) => {
          setAiStarted(true)
          setStreamText((prev) => prev + text)
        },
      })
      const created = documents.create(figmaUrl, result)
      showDocument(created)
      refreshDocs()
    } catch (err) {
      if ((err as Error).name !== 'AbortError') setError((err as Error).message)
    } finally {
      abortRef.current = null
      setStartedAt(null)
      setStreamText('')
      setAiStarted(false)
    }
  }

  function cancel() {
    abortRef.current?.abort()
  }

  const save = useCallback(() => {
    if (!doc || !dirty) return
    try {
      const updated = documents.update(doc.id, draft)
      setDoc(updated)
      setBaseline(updated.markdown)
      refreshDocs()
    } catch (e) {
      setError((e as Error).message)
    }
  }, [doc, dirty, draft, refreshDocs])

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
    if (!dirty && !generating) return
    const onBeforeUnload = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', onBeforeUnload)
    return () => window.removeEventListener('beforeunload', onBeforeUnload)
  }, [dirty, generating])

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
              <li key={d.id} className="doc-row">
                <button
                  className={d.id === doc?.id ? 'doc-item active' : 'doc-item'}
                  onClick={() => openDocument(d.id)}
                >
                  <span className="doc-item-title">{d.title}</span>
                  <span className="doc-item-date">{new Date(d.updated_at).toLocaleString('ko-KR')}</span>
                </button>
                <button
                  className="doc-delete"
                  aria-label={`${d.title} 삭제`}
                  title="삭제"
                  onClick={() => deleteDocument(d.id, d.title)}
                >
                  ×
                </button>
              </li>
            ))}
          </ul>
        )}
        <p className="storage-note">문서는 이 브라우저에만 저장됩니다.</p>
      </aside>

      <main className="main">
        <form className="url-form" onSubmit={handleSubmit}>
          <input
            type="url"
            placeholder="피그마 파일 URL을 붙여 넣으세요"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            disabled={generating}
          />
          <button type="submit" disabled={generating || url.trim() === ''}>
            {generating ? '생성 중…' : '문서 만들기'}
          </button>
        </form>

        {generating && (
          <div className="status">
            <span className="spinner" aria-hidden />
            <span className="status-text">
              {phase} · {elapsed}초
              {streamText === '' && <span className="status-hint"> (보통 30초~1분 30초)</span>}
            </span>
            <button className="link" onClick={cancel}>
              취소
            </button>
          </div>
        )}
        {generating && streamText !== '' && (
          <pre ref={previewRef} className="stream-preview" aria-live="polite">
            {/* 모델이 앞에 붙이는 ```markdown 줄은 미리보기에서 숨긴다 (최종본에서는 서버가 제거) */}
            {streamText.replace(/^\s*```(?:markdown|md)?[^\S\n]*\n?/, '')}
            <span className="stream-cursor" aria-hidden />
          </pre>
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
                <div className="doc-meta">
                  <a className="doc-source" href={doc.figma_url} target="_blank" rel="noreferrer">
                    원본 피그마 보드 열기
                  </a>
                  {doc.model && (
                    <span>
                      {doc.model}
                      {doc.usage && ` · ${(doc.usage.elapsed_ms / 1000).toFixed(1)}초`}
                    </span>
                  )}
                </div>
              </div>
              <div className="doc-actions">
                <span className="save-state">{dirty ? '수정됨' : '저장됨'}</span>
                <button onClick={save} disabled={!dirty}>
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
          !generating && (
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
