import React, { useState } from 'react';
import { BookOpen, CheckCircle2, Circle, Eye } from 'lucide-react';

interface QuickHideScreenProps {
  onRestore: () => void;
}

const STUDY_TASKS = [
  { id: 's1', text: 'Summarize Chapter 4 key definitions' },
  { id: 's2', text: 'Review lecture slides from Tuesday' },
  { id: 's3', text: 'Draft outline for upcoming seminar notes' },
  { id: 's4', text: 'Check library book return date' },
];

/**
 * Neutral decoy screen for shared-device safety (instant Shift+Esc or header toggle).
 * Masks all sensitive wellbeing and clinical content immediately.
 */
export const QuickHideScreen: React.FC<QuickHideScreenProps> = ({ onRestore }) => {
  const [checked, setChecked] = useState<string[]>(['s1']);

  const toggle = (id: string) => {
    setChecked((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-800 p-6 sm:p-10">
      <div className="max-w-2xl mx-auto space-y-6">
        <header className="flex items-center justify-between border-b border-slate-200 pb-4">
          <div className="flex items-center gap-2.5">
            <BookOpen className="w-5 h-5 text-slate-600" />
            <div>
              <h1 className="text-lg font-semibold text-slate-900">Study Notes & Checklist</h1>
              <p className="text-xs text-slate-500">Personal reading tracker</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onRestore}
            aria-label="Return to Aven"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs text-slate-500 hover:text-slate-900 transition-colors"
          >
            <Eye className="w-3.5 h-3.5" />
            Resume
          </button>
        </header>

        <section className="rounded-2xl bg-white border border-slate-200 p-5 space-y-3">
          <h2 className="text-sm font-semibold text-slate-800">Weekly Reading Tasks</h2>
          <div className="space-y-2">
            {STUDY_TASKS.map((task) => {
              const done = checked.includes(task.id);
              return (
                <button
                  key={task.id}
                  type="button"
                  onClick={() => toggle(task.id)}
                  className="w-full flex items-center gap-3 p-3 rounded-xl hover:bg-slate-50 text-left text-sm"
                >
                  {done ? (
                    <CheckCircle2 className="w-4 h-4 text-slate-600 shrink-0" />
                  ) : (
                    <Circle className="w-4 h-4 text-slate-300 shrink-0" />
                  )}
                  <span className={done ? 'line-through text-slate-400' : 'text-slate-700'}>
                    {task.text}
                  </span>
                </button>
              );
            })}
          </div>
        </section>

        <p className="text-[11px] text-slate-400 text-center">
          Press Shift + Esc anytime to toggle this quick-cover screen.
        </p>
      </div>
    </div>
  );
};
