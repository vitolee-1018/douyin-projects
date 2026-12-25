/**
 * 奶油法式轻提示胶囊（替代阻塞画面中心的系统黑色 Toast）
 * 固定悬浮于导航栏下方、完全透传点击（pointer-events-none），不遮挡棋盘与拍立得主体。
 */
import { useEffect, useRef, useState } from 'react';
import { Text, View } from '@tarojs/components';
import { BakeryIcon } from '@/components/BakeryUi';
import { useCustomNavLayout } from '@/hooks/use-custom-nav-layout';
import { subscribeToast, type ToastPayload } from '@/lib/dy-microapp-bridge';

export function FloatingToast() {
  const { paddingTop } = useCustomNavLayout();
  const [toast, setToast] = useState<ToastPayload | null>(null);
  const [visible, setVisible] = useState(false);
  const hideTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const clearTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const clearTimers = () => {
      if (hideTimerRef.current) {
        clearTimeout(hideTimerRef.current);
        hideTimerRef.current = null;
      }
      if (clearTimerRef.current) {
        clearTimeout(clearTimerRef.current);
        clearTimerRef.current = null;
      }
    };

    const unsubscribe = subscribeToast((payload) => {
      clearTimers();
      setToast(payload);
      setVisible(true);
      hideTimerRef.current = setTimeout(() => {
        setVisible(false);
        clearTimerRef.current = setTimeout(() => {
          setToast((cur) => (cur && cur.id === payload.id ? null : cur));
        }, 220);
      }, payload.duration);
    });

    return () => {
      unsubscribe();
      clearTimers();
    };
  }, []);

  if (!toast) return null;

  const pillClass =
    toast.tone === 'success'
      ? 'border-[#7CB798]/85 bg-[#F2FBF6]/95 text-[#2D5E46]'
      : toast.tone === 'warn'
        ? 'border-[#F07C8C]/85 bg-[#FFF4F6]/95 text-[#8B3345]'
        : 'border-[#E5C8A6] bg-[#FFFBF4]/95 text-[#5B3E31]';

  return (
    <View
      className="pointer-events-none fixed right-3 left-3 z-[80] flex flex-row justify-center"
      style={{ top: `${paddingTop + 36}px` }}
    >
      <View
        className={`flex max-w-[92%] flex-row items-center gap-1.5 rounded-full border px-3.5 py-1.5 shadow-md transition-all duration-200 ${pillClass} ${
          visible ? 'translate-y-0 opacity-100' : '-translate-y-2 opacity-0'
        }`}
      >
        {toast.tone === 'success' ? (
          <BakeryIcon name="sparkles" size={13} color="#4E9A74" />
        ) : toast.tone === 'warn' ? (
          <View className="h-2 w-2 shrink-0 rounded-full bg-[#EB5E74]" />
        ) : (
          <View className="h-2 w-2 shrink-0 rounded-full bg-[#E89B4C]" />
        )}
        <Text className="text-xs font-semibold leading-snug">{toast.title}</Text>
      </View>
    </View>
  );
}
