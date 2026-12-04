import type { ButtonProps } from '@tarojs/components';
import { Button as TaroButton } from '@tarojs/components';

export function UiButton(props: ButtonProps) {
  return <TaroButton {...props} />;
}
