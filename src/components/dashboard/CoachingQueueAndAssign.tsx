'use client'
import { useState } from 'react'
import CoachingQueuePanel from './CoachingQueuePanel'
import AssignPanel, { type AssignPrefill } from './AssignPanel'
import type { CoachingQueueEntry } from '@/lib/coaching-queue'
import type { ManagerAssignmentView } from '@/lib/assignments'
import { Panel } from './DashChrome'

interface Props {
  queue: CoachingQueueEntry[]
  current: ManagerAssignmentView | null
  reps: { id: string; name: string | null }[]
}

/**
 * Owns the shared "suggest → prefill the assignment form" handoff between
 * the coaching queue and AssignPanel — two separately-titled panels that
 * need to talk to each other, so both live under one client component.
 */
export default function CoachingQueueAndAssign({ queue, current, reps }: Props) {
  const [prefill, setPrefill] = useState<AssignPrefill | null>(null)

  return (
    <>
      <Panel titleKey="dash.panel.queue">
        <CoachingQueuePanel
          queue={queue}
          onSuggest={entry => setPrefill({ target_type: 'level', target_key: String(entry.suggestedLevel), rep_id: entry.rep_id })}
        />
      </Panel>
      <Panel titleKey="dash.panel.assign">
        <AssignPanel current={current} reps={reps} prefill={prefill} />
      </Panel>
    </>
  )
}
