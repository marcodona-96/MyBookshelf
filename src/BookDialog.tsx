import { useLayoutEffect, useRef } from 'react'
import type { ReactNode } from 'react'

export default function BookDialog({ titleId, onClose, children }: {
  titleId: string; onClose: () => void; children: ReactNode
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  useLayoutEffect(() => {
    const element = dialog.current
    const scrollY = window.scrollY
    const scrollX = window.scrollX
    const body = document.body
    const root = document.documentElement
    const properties = ['position', 'top', 'left', 'right', 'width', 'overflow'] as const
    const previous = properties.map(property => ({ property, value: body.style.getPropertyValue(property), priority: body.style.getPropertyPriority(property) }))
    const rootOverflow = root.style.getPropertyValue('overflow')
    const rootPriority = root.style.getPropertyPriority('overflow')
    body.style.position = 'fixed'
    body.style.top = `-${scrollY}px`
    body.style.left = '0'
    body.style.right = '0'
    body.style.width = '100%'
    body.style.overflow = 'hidden'
    root.style.overflow = 'hidden'
    element?.showModal()
    return () => {
      element?.close()
      previous.forEach(({ property, value, priority }) => {
        if (value) body.style.setProperty(property, value, priority)
        else body.style.removeProperty(property)
      })
      if (rootOverflow) root.style.setProperty('overflow', rootOverflow, rootPriority)
      else root.style.removeProperty('overflow')
      window.scrollTo({ left: scrollX, top: scrollY, behavior: 'instant' })
    }
  }, [])

  return <dialog ref={dialog} className="book-dialog" aria-labelledby={titleId} onCancel={event => {
    event.preventDefault()
    onClose()
  }} onClick={event => {
    if (event.target === event.currentTarget) onClose()
  }}>{children}</dialog>
}
