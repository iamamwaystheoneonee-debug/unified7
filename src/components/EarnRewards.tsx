import React from 'react';
import { BookOpen, ShieldAlert } from 'lucide-react';
import { Quiz } from '../types';

interface EarnRewardsProps {
  quizzes: Quiz[];
  onCompleteQuiz: (quizId: string, rewardSymbol: string, rewardAmount: number) => void;
}

export default function EarnRewards({ quizzes }: EarnRewardsProps) {
  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <div className="rounded-2xl border border-amber-500/30 bg-slate-950 p-5 text-slate-100">
        <div className="flex items-center gap-2 text-sm font-bold"><ShieldAlert className="h-5 w-5 text-amber-300" /> Learning rewards are not configured</div>
        <p className="mt-2 text-xs leading-relaxed text-slate-400">Educational content may be reviewed, but no token reward, bonus balance, or claimable amount is issued. Quiz completion does not alter your wallet or ledger.</p>
      </div>
      <div className="rounded-2xl border border-slate-800 bg-slate-950 p-5 text-slate-100">
        <div className="flex items-center gap-2 text-sm font-bold"><BookOpen className="h-5 w-5 text-slate-400" /> Available learning topics</div>
        {quizzes.length === 0 ? <p className="mt-3 text-xs text-slate-500">No learning modules are available.</p> : (
          <ul className="mt-3 space-y-2">
            {quizzes.map((quiz) => <li key={quiz.id} className="rounded-xl bg-slate-900 p-3 text-xs text-slate-300">{quiz.title}</li>)}
          </ul>
        )}
      </div>
    </div>
  );
}
