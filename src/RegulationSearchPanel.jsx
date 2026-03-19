import { useEffect, useState } from 'react'
import './regulation-search.css'

function RegulationSearchPanel() {
  const [query, setQuery] = useState('')
  const [meta, setMeta] = useState(null)
  const [results, setResults] = useState([])
  const [fullText, setFullText] = useState('')
  const [loadingMeta, setLoadingMeta] = useState(true)
  const [searching, setSearching] = useState(false)
  const [loadingText, setLoadingText] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    let isMounted = true

    async function loadMeta() {
      setLoadingMeta(true)
      setError('')

      try {
        const response = await fetch('/api/regulations/local/meta')
        if (!response.ok) {
          throw new Error(`HTTP ${response.status}`)
        }
        const data = await response.json()
        if (isMounted) {
          setMeta(data)
        }
      } catch (err) {
        if (isMounted) {
          setError(err instanceof Error ? err.message : String(err))
        }
      } finally {
        if (isMounted) {
          setLoadingMeta(false)
        }
      }
    }

    loadMeta()

    return () => {
      isMounted = false
    }
  }, [])

  async function handleSearch(event) {
    event.preventDefault()

    const q = query.trim()
    if (!q) {
      setResults([])
      return
    }

    setSearching(true)
    setError('')

    try {
      const response = await fetch(
        `/api/regulations/local/search?q=${encodeURIComponent(q)}&limit=25`,
      )
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`)
      }
      const data = await response.json()
      setResults(data.results || [])
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setSearching(false)
    }
  }

  async function handleLoadFullText() {
    if (fullText) {
      return
    }

    setLoadingText(true)
    setError('')

    try {
      const response = await fetch('/api/regulations/local/content')
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`)
      }
      const data = await response.json()
      setFullText(data.fullText || '')
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setLoadingText(false)
    }
  }

  return (
    <section className="reg-search-shell" aria-labelledby="reg-search-title">
      <div className="reg-search-card">
        <div className="reg-search-header">
          <p className="reg-chip">תקנות מקומיות</p>
          <h2 id="reg-search-title">חיפוש בתוך קובץ התקנות שהוספת</h2>
          <p>
            החיפוש מתבצע אצלך בשרת מתוך הקובץ המקומי, בלי תלות ב־Nevo בזמן
            החיפוש.
          </p>
        </div>

        <div className="reg-meta-card">
          {loadingMeta ? (
            <p>טוען פרטי קובץ...</p>
          ) : meta ? (
            <>
              <p className="reg-meta-title">{meta.title}</p>
              <p className="reg-meta-row">
                קובץ: <code>{meta.fileName}</code>
              </p>
              <p className="reg-meta-row">
                בלוקים לחיפוש: <strong>{meta.blocksCount}</strong>
              </p>
            </>
          ) : (
            <p>לא נטענו פרטי הקובץ.</p>
          )}
        </div>

        <form className="reg-search-form" onSubmit={handleSearch}>
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="לדוגמה: סוכרת, עין, לב, נכות..."
            aria-label="חיפוש בתקנות"
          />
          <button type="submit" disabled={searching}>
            {searching ? 'מחפש...' : 'חפש'}
          </button>
          <button
            type="button"
            className="secondary"
            onClick={handleLoadFullText}
            disabled={loadingText}
          >
            {loadingText ? 'טוען תוכן...' : 'טען תוכן מלא'}
          </button>
        </form>

        {error ? <p className="reg-error">שגיאה: {error}</p> : null}

        <div className="reg-results">
          {results.length === 0 && query.trim() ? (
            <p className="reg-empty">לא נמצאו תוצאות עבור "{query.trim()}".</p>
          ) : null}

          {results.map((result) => (
            <article key={result.id} className="reg-result-item">
              <header>
                <span className="reg-result-id">בלוק {result.id}</span>
                <span className="reg-result-score">ציון {result.score}</span>
              </header>
              <p>{result.snippet}</p>
              <details>
                <summary>הצג טקסט מלא של הבלוק</summary>
                <pre>{result.text}</pre>
              </details>
            </article>
          ))}
        </div>

        <details className="reg-fulltext-panel" onToggle={handleLoadFullText}>
          <summary>הצג את כל תוכן הקובץ (טקסט מלא)</summary>
          {loadingText ? <p>טוען תוכן מלא...</p> : null}
          {fullText ? <pre>{fullText}</pre> : null}
        </details>

        <div className="reg-links">
          <a href="/api/regulations/local/html" target="_blank" rel="noreferrer">
            פתח את ה־HTML המקורי דרך השרת
          </a>
        </div>
      </div>
    </section>
  )
}

export default RegulationSearchPanel
