/**
 * 《猫猫甜品屋》零依赖轻量原生 UI 组件与几何图标（替代 lucide-taro & vibecoding-sdk-taro/ui）
 * - 纯 @tarojs/components 原生实现，显著降低首包 vendors.js 体积
 * - 完整保留 openType="share" / dataChannel="video" / openType="agreePrivacyAuthorization" 抖音开放能力
 */
import type { ReactNode } from 'react';
import { Button as TaroButton, Text, View } from '@tarojs/components';

export interface BakeryButtonProps {
  size?: 'sm' | 'md';
  variant?: 'solid' | 'outline';
  className?: string;
  disabled?: boolean;
  id?: string;
  openType?: 'share' | 'agreePrivacyAuthorization';
  dataChannel?: string;
  onClick?: (e: any) => void;
  onAgreePrivacyAuthorization?: (e: any) => void;
  children?: ReactNode;
}

export function BakeryButton({
  size = 'md',
  variant = 'solid',
  className = '',
  disabled = false,
  id,
  openType,
  dataChannel,
  onClick,
  onAgreePrivacyAuthorization,
  children,
}: BakeryButtonProps) {
  const sizeClass = size === 'sm' ? 'h-8 px-2.5 text-xs' : 'h-10 px-4 text-sm';
  const variantClass =
    variant === 'outline' ? 'border border-[#D5BC9D] bg-[#FFFBF4] text-[#5B3E31]' : '';
  const baseClass = `inline-flex flex-row items-center justify-center font-bold leading-none transition-opacity active:opacity-80 ${
    disabled ? 'opacity-60' : ''
  } ${sizeClass} ${variantClass} ${className}`.trim();

  const isPrimitiveChild = typeof children === 'string' || typeof children === 'number';

  if (openType) {
    return (
      <TaroButton
        id={id}
        openType={openType as any}
        dataChannel={dataChannel}
        data-channel={dataChannel}
        disabled={disabled}
        className={`m-0 after:border-0 ${baseClass}`}
        style={{ margin: 0, lineHeight: 1 }}
        onClick={onClick}
        onAgreePrivacyAuthorization={onAgreePrivacyAuthorization as any}
      >
        {isPrimitiveChild ? <Text className="leading-none">{children}</Text> : children}
      </TaroButton>
    );
  }

  return (
    <View
      id={id}
      className={baseClass}
      onClick={disabled ? undefined : onClick}
    >
      {isPrimitiveChild ? <Text className="leading-none">{children}</Text> : children}
    </View>
  );
}

export type BakeryIconName =
  | 'arrowLeft'
  | 'award'
  | 'bookOpen'
  | 'calendar'
  | 'camera'
  | 'cat'
  | 'clock'
  | 'coins'
  | 'download'
  | 'gift'
  | 'heart'
  | 'package'
  | 'pencil'
  | 'refreshCw'
  | 'share2'
  | 'sparkles'
  | 'star'
  | 'store'
  | 'trash2'
  | 'trophy'
  | 'undo2'
  | 'video'
  | 'volume2'
  | 'volumeX'
  | 'x'
  | 'zap';

export interface BakeryIconProps {
  name: BakeryIconName;
  size?: number;
  color?: string;
}

const SYMBOL_MAP: Partial<Record<BakeryIconName, string>> = {
  arrowLeft: '←',
  download: '↓',
  heart: '♥',
  pencil: '✎',
  refreshCw: '↻',
  share2: '↗',
  sparkles: '✦',
  star: '★',
  undo2: '↩',
  video: '▶',
  x: '×',
  zap: '⚡',
};

export function BakeryIcon({ name, size = 14, color = '#5B3E31' }: BakeryIconProps) {
  const sym = SYMBOL_MAP[name];
  if (sym) {
    const fontSize =
      name === 'x'
        ? Math.round(size * 1.15)
        : name === 'zap'
          ? Math.round(size * 0.92)
          : Math.round(size * 0.96);
    return (
      <View
        className="inline-flex shrink-0 items-center justify-center"
        style={{ width: `${size}px`, height: `${size}px` }}
      >
        <Text
          className="font-bold leading-none"
          style={{ color, fontSize: `${fontSize}px`, lineHeight: `${size}px` }}
        >
          {sym}
        </Text>
      </View>
    );
  }

  const bw = Math.max(1.5, Math.round(size * 0.11));

  if (name === 'coins') {
    const inner = Math.max(4, Math.round(size * 0.36));
    return (
      <View
        className="inline-flex shrink-0 items-center justify-center rounded-full"
        style={{
          width: `${size}px`,
          height: `${size}px`,
          borderWidth: `${bw}px`,
          borderStyle: 'solid',
          borderColor: color,
        }}
      >
        <View
          className="rounded-full"
          style={{ width: `${inner}px`, height: `${inner}px`, backgroundColor: color }}
        />
      </View>
    );
  }

  if (name === 'cat') {
    const head = Math.round(size * 0.72);
    const ear = Math.max(3, Math.round(size * 0.28));
    return (
      <View
        className="relative inline-flex shrink-0 items-end justify-center"
        style={{ width: `${size}px`, height: `${size}px` }}
      >
        <View
          style={{
            position: 'absolute',
            top: `${Math.round(size * 0.1)}px`,
            left: `${Math.round(size * 0.16)}px`,
            width: `${ear}px`,
            height: `${ear}px`,
            backgroundColor: color,
            transform: 'rotate(20deg)',
            borderRadius: '1px',
          }}
        />
        <View
          style={{
            position: 'absolute',
            top: `${Math.round(size * 0.1)}px`,
            right: `${Math.round(size * 0.16)}px`,
            width: `${ear}px`,
            height: `${ear}px`,
            backgroundColor: color,
            transform: 'rotate(-20deg)',
            borderRadius: '1px',
          }}
        />
        <View
          className="rounded-full"
          style={{
            width: `${head}px`,
            height: `${Math.round(head * 0.85)}px`,
            borderWidth: `${bw}px`,
            borderStyle: 'solid',
            borderColor: color,
            backgroundColor: 'transparent',
            marginBottom: `${Math.max(1, Math.round(size * 0.06))}px`,
          }}
        />
      </View>
    );
  }

  if (name === 'store') {
    return (
      <View
        className="inline-flex shrink-0 flex-col items-center justify-center"
        style={{ width: `${size}px`, height: `${size}px`, gap: '1px' }}
      >
        <View
          style={{
            width: `${Math.round(size * 0.92)}px`,
            height: `${Math.max(3, Math.round(size * 0.3))}px`,
            backgroundColor: color,
            borderTopLeftRadius: '3px',
            borderTopRightRadius: '3px',
          }}
        />
        <View
          style={{
            width: `${Math.round(size * 0.78)}px`,
            height: `${Math.max(5, Math.round(size * 0.52))}px`,
            borderWidth: `${bw}px`,
            borderStyle: 'solid',
            borderColor: color,
            borderBottomLeftRadius: '2px',
            borderBottomRightRadius: '2px',
          }}
        />
      </View>
    );
  }

  if (name === 'package') {
    return (
      <View
        className="inline-flex shrink-0 flex-col items-center justify-center"
        style={{ width: `${size}px`, height: `${size}px` }}
      >
        <View
          className="relative flex flex-col justify-between"
          style={{
            width: `${Math.round(size * 0.76)}px`,
            height: `${Math.round(size * 0.86)}px`,
            borderWidth: `${bw}px`,
            borderStyle: 'solid',
            borderColor: color,
            borderRadius: '3px',
          }}
        >
          <View
            style={{
              position: 'absolute',
              top: '38%',
              left: 0,
              right: 0,
              height: `${bw}px`,
              backgroundColor: color,
            }}
          />
          <View
            style={{
              position: 'absolute',
              top: '55%',
              right: '2px',
              width: `${bw}px`,
              height: `${Math.max(3, Math.round(size * 0.2))}px`,
              backgroundColor: color,
            }}
          />
        </View>
      </View>
    );
  }

  if (name === 'bookOpen') {
    const pageW = Math.max(4, Math.round(size * 0.42));
    const pageH = Math.max(6, Math.round(size * 0.72));
    return (
      <View
        className="inline-flex shrink-0 flex-row items-center justify-center"
        style={{ width: `${size}px`, height: `${size}px` }}
      >
        <View
          style={{
            width: `${pageW}px`,
            height: `${pageH}px`,
            borderWidth: `${bw}px`,
            borderStyle: 'solid',
            borderColor: color,
            borderRadius: '2px',
            marginRight: '-1px',
          }}
        />
        <View
          style={{
            width: `${pageW}px`,
            height: `${pageH}px`,
            borderWidth: `${bw}px`,
            borderStyle: 'solid',
            borderColor: color,
            borderRadius: '2px',
          }}
        />
      </View>
    );
  }

  if (name === 'trophy') {
    return (
      <View
        className="inline-flex shrink-0 flex-col items-center justify-center"
        style={{ width: `${size}px`, height: `${size}px` }}
      >
        <View
          style={{
            width: `${Math.round(size * 0.66)}px`,
            height: `${Math.round(size * 0.5)}px`,
            borderWidth: `${bw}px`,
            borderStyle: 'solid',
            borderColor: color,
            borderBottomLeftRadius: `${Math.round(size * 0.3)}px`,
            borderBottomRightRadius: `${Math.round(size * 0.3)}px`,
          }}
        />
        <View
          style={{
            width: `${bw}px`,
            height: `${Math.max(2, Math.round(size * 0.2))}px`,
            backgroundColor: color,
          }}
        />
        <View
          style={{
            width: `${Math.round(size * 0.52)}px`,
            height: `${bw}px`,
            backgroundColor: color,
            borderRadius: '1px',
          }}
        />
      </View>
    );
  }

  if (name === 'clock') {
    return (
      <View
        className="relative inline-flex shrink-0 items-center justify-center rounded-full"
        style={{
          width: `${size}px`,
          height: `${size}px`,
          borderWidth: `${bw}px`,
          borderStyle: 'solid',
          borderColor: color,
        }}
      >
        <View
          style={{
            position: 'absolute',
            top: '22%',
            left: '48%',
            width: `${bw}px`,
            height: '32%',
            backgroundColor: color,
          }}
        />
        <View
          style={{
            position: 'absolute',
            top: '48%',
            left: '48%',
            width: '28%',
            height: `${bw}px`,
            backgroundColor: color,
          }}
        />
      </View>
    );
  }

  if (name === 'gift') {
    return (
      <View
        className="relative inline-flex shrink-0 items-center justify-center"
        style={{
          width: `${Math.round(size * 0.86)}px`,
          height: `${Math.round(size * 0.86)}px`,
          borderWidth: `${bw}px`,
          borderStyle: 'solid',
          borderColor: color,
          borderRadius: '2px',
        }}
      >
        <View
          style={{
            position: 'absolute',
            top: 0,
            bottom: 0,
            left: '44%',
            width: `${bw}px`,
            backgroundColor: color,
          }}
        />
        <View
          style={{
            position: 'absolute',
            left: 0,
            right: 0,
            top: '36%',
            height: `${bw}px`,
            backgroundColor: color,
          }}
        />
      </View>
    );
  }

  if (name === 'camera') {
    const lens = Math.max(3, Math.round(size * 0.36));
    return (
      <View
        className="inline-flex shrink-0 items-center justify-center"
        style={{
          width: `${size}px`,
          height: `${Math.round(size * 0.78)}px`,
          borderWidth: `${bw}px`,
          borderStyle: 'solid',
          borderColor: color,
          borderRadius: '3px',
        }}
      >
        <View
          className="rounded-full"
          style={{
            width: `${lens}px`,
            height: `${lens}px`,
            borderWidth: `${Math.max(1, bw - 0.3)}px`,
            borderStyle: 'solid',
            borderColor: color,
          }}
        />
      </View>
    );
  }

  if (name === 'calendar') {
    return (
      <View
        className="inline-flex shrink-0 flex-col overflow-hidden"
        style={{
          width: `${Math.round(size * 0.88)}px`,
          height: `${Math.round(size * 0.88)}px`,
          borderWidth: `${bw}px`,
          borderStyle: 'solid',
          borderColor: color,
          borderRadius: '2px',
        }}
      >
        <View style={{ width: '100%', height: '32%', backgroundColor: color }} />
      </View>
    );
  }

  if (name === 'award') {
    const medal = Math.round(size * 0.64);
    return (
      <View
        className="inline-flex shrink-0 flex-col items-center justify-center"
        style={{ width: `${size}px`, height: `${size}px` }}
      >
        <View
          className="rounded-full"
          style={{
            width: `${medal}px`,
            height: `${medal}px`,
            borderWidth: `${bw}px`,
            borderStyle: 'solid',
            borderColor: color,
          }}
        />
        <View
          style={{
            width: `${Math.round(size * 0.32)}px`,
            height: `${Math.max(3, Math.round(size * 0.28))}px`,
            borderLeftWidth: `${bw}px`,
            borderRightWidth: `${bw}px`,
            borderStyle: 'solid',
            borderColor: color,
          }}
        />
      </View>
    );
  }

  if (name === 'volume2' || name === 'volumeX') {
    return (
      <View
        className="inline-flex shrink-0 flex-row items-center justify-center"
        style={{ width: `${size}px`, height: `${size}px`, gap: '1px' }}
      >
        <View
          style={{
            width: `${Math.max(4, Math.round(size * 0.4))}px`,
            height: `${Math.max(5, Math.round(size * 0.48))}px`,
            backgroundColor: color,
            borderRadius: '1px',
          }}
        />
        {name === 'volume2' ? (
          <View
            className="rounded-r-full"
            style={{
              width: `${Math.max(3, Math.round(size * 0.26))}px`,
              height: `${Math.max(6, Math.round(size * 0.56))}px`,
              borderRightWidth: `${bw}px`,
              borderStyle: 'solid',
              borderColor: color,
            }}
          />
        ) : (
          <Text
            className="font-bold leading-none"
            style={{ color, fontSize: `${Math.max(9, Math.round(size * 0.78))}px`, lineHeight: `${size}px` }}
          >
            ×
          </Text>
        )}
      </View>
    );
  }

  // trash2 fallback
  return (
    <View
      className="inline-flex shrink-0 flex-col items-center justify-center"
      style={{ width: `${size}px`, height: `${size}px`, gap: '1px' }}
    >
      <View
        style={{
          width: `${Math.round(size * 0.84)}px`,
          height: `${bw}px`,
          backgroundColor: color,
        }}
      />
      <View
        style={{
          width: `${Math.round(size * 0.64)}px`,
          height: `${Math.round(size * 0.62)}px`,
          borderWidth: `${bw}px`,
          borderStyle: 'solid',
          borderColor: color,
          borderBottomLeftRadius: '2px',
          borderBottomRightRadius: '2px',
        }}
      />
    </View>
  );
}
