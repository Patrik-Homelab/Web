import type { UserState } from '$/types/types';
import type { PageMeta } from './seo';
import type { z } from 'zod';
import template from './lang/_template';

type Language = z.infer<typeof template>;

type State = {
  lang: Language;
  selectedLang: string;
  languages: Record<
    string,
    {
      name: string;
      flag: string;
    }
  >;
  path: string;
  userState: UserState;
  starsEnabled?: boolean;
  alterEgo?: boolean;
  meta?: PageMeta;
};

const state = $state({}) as State;

export const setState = (newState: Partial<State>) => {
  Object.assign(state, newState);
};

export const setMeta = (meta: State['meta']) => {
  state.meta = meta;
};

export const getState = () => {
  return state as State;
};
