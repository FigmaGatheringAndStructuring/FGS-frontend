// fetch 응답 본문의 SSE(text/event-stream)를 읽는다.
//
// EventSource는 GET만 되고 오류 응답 본문을 읽을 수 없어서 fetch + ReadableStream으로 직접 파싱한다.
// 네트워크 조각(chunk)은 줄 중간, 한글 글자 중간, \r\n 사이 어디서든 잘릴 수 있으므로
//   - TextDecoder({stream: true})로 글자가 잘려도 이어 붙이고
//   - 완성된 줄만 처리하고 남은 부분은 다음 조각과 합친다.

export interface SseEvent {
  event: string // event: 줄이 없으면 'message'
  data: string
}

/** 스트림에서 SSE 이벤트를 하나씩 꺼낸다. 주석 줄(`: ping`)은 건너뛴다. */
export async function* readSse(body: ReadableStream<Uint8Array>): AsyncGenerator<SseEvent> {
  const reader = body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  let eventName = ''
  let dataLines: string[] = []

  function* takeLines(final: boolean): Generator<string> {
    for (;;) {
      const m = /\r\n|\r|\n/.exec(buffer)
      if (!m) break
      // 조각이 '\r'로 끝나면 다음 조각이 '\n'으로 시작할 수 있으니 기다린다
      if (m[0] === '\r' && m.index === buffer.length - 1 && !final) break
      const line = buffer.slice(0, m.index)
      buffer = buffer.slice(m.index + m[0].length)
      yield line
    }
    if (final && buffer) {
      yield buffer
      buffer = ''
    }
  }

  function* handleLine(line: string): Generator<SseEvent> {
    if (line === '') {
      // 빈 줄 = 이벤트 하나 끝
      if (dataLines.length > 0) yield { event: eventName || 'message', data: dataLines.join('\n') }
      eventName = ''
      dataLines = []
      return
    }
    if (line.startsWith(':')) return // 연결 유지용 주석
    const colon = line.indexOf(':')
    const field = colon < 0 ? line : line.slice(0, colon)
    const value = colon < 0 ? '' : line.slice(colon + 1).replace(/^ /, '')
    if (field === 'event') eventName = value
    else if (field === 'data') dataLines.push(value)
  }

  try {
    for (;;) {
      const { value, done } = await reader.read()
      if (value) buffer += decoder.decode(value, { stream: true })
      if (done) buffer += decoder.decode()
      for (const line of takeLines(done)) yield* handleLine(line)
      if (done) {
        yield* handleLine('') // 마지막 빈 줄 없이 끝난 이벤트도 처리
        return
      }
    }
  } finally {
    reader.releaseLock()
  }
}
