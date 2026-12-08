import { Toaster as Sonner } from 'react-hot-toast'

export function Toaster() {
  return (
    <Sonner
      position="top-right"
      toastOptions={{
        className: '',
        style: {
          background: 'var(--toast-bg)',
          color: 'var(--toast-color)',
        },
      }}
    />
  )
}
