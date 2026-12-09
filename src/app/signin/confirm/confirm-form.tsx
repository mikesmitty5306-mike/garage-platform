'use client'
import { useEffect, useState } from 'react'

export function ConfirmForm({
  id,
  confirmAction,
}: {
  id: string
  confirmAction: (form: FormData) => Promise<void>
}) {
  const [token, setToken] = useState<string | null>(null)
  useEffect(() => {
    setToken(window.location.hash.slice(1))
  }, [])
  return (
    <form action={confirmAction}>
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="link" value={token || ''} />
      <button className="btn" disabled={!token}>
        Confirm sign in
      </button>
      {token === '' && <p>This link is incomplete. Use the code in your email.</p>}
      <p>
        <a className="textlink" href={'/signin/inbox?id=' + encodeURIComponent(id)}>
          Enter the code from your email
        </a>
      </p>
    </form>
  )
}
