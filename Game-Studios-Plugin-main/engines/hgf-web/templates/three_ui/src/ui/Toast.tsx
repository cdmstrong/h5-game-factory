import { AnimatePresence, motion } from 'motion/react';
import { useEffect } from 'react';

export type ToastState = { id: number; text: string; kind: 'info' | 'warn' } | null;

/**
 * 提示条：纯 DOM，覆盖在 canvas 之上。
 *
 * 用 Motion 只做 DOM 面板动画（docs/05 的规则：Motion 不进画布）。
 */
export function Toast({ toast, onDone }: { toast: ToastState; onDone: () => void }) {
    useEffect(() => {
        if (!toast) return;
        const timer = window.setTimeout(onDone, 1700);
        return () => window.clearTimeout(timer);
    }, [toast, onDone]);

    return (
        <div
            className="pointer-events-none absolute left-1/2 z-20 -translate-x-1/2"
            style={{ bottom: 'calc(env(safe-area-inset-bottom, 0px) + 56px)' }}
        >
            <AnimatePresence>
                {toast && (
                    <motion.div
                        key={toast.id}
                        initial={{ opacity: 0, y: 10, scale: 0.96 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, y: -8, scale: 0.98 }}
                        transition={{ duration: 0.16 }}
                        data-testid="toast"
                        className={`whitespace-nowrap rounded-lg border px-4 py-2 text-sm backdrop-blur-sm ${
                            toast.kind === 'warn'
                                ? 'border-shop-warn/50 bg-shop-warn/15 text-shop-warn'
                                : 'border-shop-border/60 bg-shop-panel/95 text-shop-text'
                        }`}
                    >
                        {toast.text}
                    </motion.div>
                )}
            </AnimatePresence>
        </div>
    );
}
