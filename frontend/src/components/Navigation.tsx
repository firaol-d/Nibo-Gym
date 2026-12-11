import { Dumbbell, Flame, LayoutDashboard, ShieldCheck, TrendingUp } from 'lucide-react';
import { triggerHaptic } from '../lib/telegram';

export type TabType = 'today' | 'train' | 'fuel' | 'progress' | 'admin';

interface NavigationProps {
  activeTab: TabType;
  onTabChange: (tab: TabType) => void;
  workoutActive?: boolean;
  isAdmin?: boolean;
}

export const Navigation: React.FC<NavigationProps> = ({
  activeTab,
  onTabChange,
  workoutActive = false,
  isAdmin = false,
}) => {
  const tabs: Array<{ id: TabType; label: string; icon: typeof LayoutDashboard }> = [
    { id: 'today', label: 'Today', icon: LayoutDashboard },
    { id: 'train', label: workoutActive ? 'Active' : 'Train', icon: Dumbbell },
    { id: 'fuel', label: 'Fuel', icon: Flame },
    { id: 'progress', label: 'Progress', icon: TrendingUp },
  ];

  if (isAdmin) {
    tabs.push({ id: 'admin', label: 'Admin', icon: ShieldCheck });
  }

  return (
    <nav className="fixed bottom-0 left-0 right-0 z-40 p-3 pb-[max(14px,env(safe-area-inset-bottom))] flex justify-center pointer-events-none">
      <div className="pointer-events-auto w-full max-w-md apple-glass rounded-full px-2 py-1 flex items-center justify-around shadow-xl border border-black/10 dark:border-white/10">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                if (activeTab !== tab.id) {
                  triggerHaptic('light');
                  onTabChange(tab.id);
                }
              }}
              className={`relative flex-1 py-1.5 px-2 rounded-full flex flex-col items-center space-y-0.5 apple-press transition-all ${
                isActive
                  ? 'bg-black/[0.06] dark:bg-white/10 text-[#0071e3] dark:text-[#2997ff] font-semibold'
                  : 'text-[#86868b] dark:text-[#a1a1a6] hover:text-[#1d1d1f] dark:hover:text-[#f5f5f7]'
              }`}
            >
              <div className="relative">
                <Icon className="w-4 h-4" />
                {tab.id === 'train' && workoutActive && (
                  <span className="absolute -top-0.5 -right-1.5 w-2 h-2 rounded-full bg-[#34c759] animate-pulse" />
                )}
              </div>
              <span className="text-[10px] tracking-tight">{tab.label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
};
