import type { Task } from '@/types';

interface TaskProgressBarProps {
  tasks: Task[];
  variant?: 'compact' | 'hub';
}

export function TaskProgressBar({
  tasks,
  variant = 'compact',
}: TaskProgressBarProps) {
  const realTasks = tasks.filter((task) => !task.is_fake);
  const total = realTasks.length;
  const completed = realTasks.filter((task) => task.completed).length;
  const percent = total > 0 ? Math.round((completed / total) * 100) : 0;

  if (variant === 'hub') {
    return (
      <div className="flex-1 flex flex-col gap-gutter-sm min-w-[260px]">
        <div className="flex items-baseline justify-between gap-gutter-md">
          <h1 className="font-code text-headline-md uppercase text-on-surface tabular-nums">
            PROVE COMPLETATE: {completed} / {total}
          </h1>
          <span className="font-code text-headline-md text-on-surface-variant tabular-nums">
            {percent}%
          </span>
        </div>
        <div
          className="w-full h-6 bg-surface-container border border-outline rounded-full overflow-hidden"
          role="progressbar"
          aria-valuenow={completed}
          aria-valuemin={0}
          aria-valuemax={total}
          aria-label="Prove completate"
        >
          <div
            className="h-full bg-success rounded-full transition-all duration-surface-enter ease-surface-enter"
            style={{ width: `${percent}%` }}
          />
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-gutter-xs w-full">
      <div className="flex items-center justify-between gap-gutter-sm">
        <span className="font-code text-label-sm uppercase text-on-surface-variant tabular-nums">
          TASK TOTALI {completed}/{total}
        </span>
        <span className="font-code text-label-sm text-on-surface tabular-nums">
          {percent}%
        </span>
      </div>
      <div
        className="w-full h-2 bg-surface-container border border-outline rounded-full overflow-hidden"
        role="progressbar"
        aria-valuenow={completed}
        aria-valuemin={0}
        aria-valuemax={total}
        aria-label="Progresso task totali"
      >
        <div
          className="h-full bg-success rounded-full transition-all duration-surface-enter ease-surface-enter"
          style={{ width: `${percent}%` }}
        />
      </div>
    </div>
  );
}
