import type { InputProps } from '@tarojs/components';
import { Input as TaroInput } from '@tarojs/components';

export function UiInput(props: InputProps) {
  return <TaroInput {...props} />;
}
