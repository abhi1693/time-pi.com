'use client'

import { useEffect } from 'react'
import { mountDashboard } from './client'

// Next's dev server hydrates this component. The static export calls the same
// controller from its deferred module without shipping the React runtime.
export default function Mount() {
  useEffect(mountDashboard, [])
  return null
}
