import { createContext, useContext } from 'react';
import { browserZone } from './countries';

/** Zona horaria que se usa para mostrar todos los horarios (la del perfil, o la del navegador). */
export const TzContext = createContext<string>(browserZone());
export const useTz = (): string => useContext(TzContext);
