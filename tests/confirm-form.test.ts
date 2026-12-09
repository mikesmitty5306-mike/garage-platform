// @vitest-environment jsdom
import { expect, test, vi } from 'vitest'
import { createElement, act } from 'react'
import { createRoot } from 'react-dom/client'
import { ConfirmForm } from '../src/app/signin/confirm/confirm-form'

test('opening the link loads its fragment into the form and waits for a customer submission', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  window.history.replaceState(null, '', '/signin/confirm?id=public-id#mail-proof')
  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  const confirmAction = vi.fn(async () => {})
  try {
    await act(() => root.render(createElement(ConfirmForm, { id: 'public-id', confirmAction })))
    const form = host.querySelector('form')!
    expect(new FormData(form).get('link')).toBe('mail-proof')
    expect(host.querySelector('button')!.disabled).toBe(false)
    expect(confirmAction).not.toHaveBeenCalled()
    await act(() => {
      form.requestSubmit()
    })
    expect(confirmAction).toHaveBeenCalledOnce()
  } finally {
    await act(() => root.unmount())
    host.remove()
    vi.unstubAllGlobals()
  }
})
