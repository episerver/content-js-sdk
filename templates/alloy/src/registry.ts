// @generated – do not edit

import { BlankExperienceContentType, BlankSectionContentType, initContentTypeRegistry, initDisplayTemplateRegistry } from '@optimizely/cms-sdk';
import type { ComponentType } from 'react';
import { initReactComponentRegistry } from '@optimizely/cms-sdk/react/server';
import { NewsContentType } from './components/News';
import { ProductContentType } from './components/Product';
import { StandardContentType } from './components/Standard';
import { StartContentType } from './components/Start';
import { ArticleContentType } from './components/base/Article';
import { ButtonContentType } from './components/base/Button';
import { ContactContentType } from './components/base/Contact';
import { EditorialContentType } from './components/base/Editorial';
import { NewsEventsListContentType } from './components/base/NewsEventsList';
import { NoticeContentType, NoticeDisplayTemplate } from './components/base/Notice';
import { SEOContentType } from './components/base/SEO';
import { TeaserContentType, TeaserDisplayTemplate } from './components/base/Teaser';
import { TeaserCardContract } from './components/contracts/TeaserCard';
import NewsComponent from './components/News';
import ProductComponent from './components/Product';
import StandardComponent, { tags as StandardComponentTags } from './components/Standard';
import StartComponent from './components/Start';
import ArticleComponent from './components/base/Article';
import ButtonComponent from './components/base/Button';
import ContactComponent from './components/base/Contact';
import EditorialComponent from './components/base/Editorial';
import NewsEventsListComponent from './components/base/NewsEventsList';
import NoticeComponent from './components/base/Notice';
import TeaserComponent from './components/base/Teaser';

// Content types to register
export const contentTypes = [
  BlankExperienceContentType,
  BlankSectionContentType,
  NewsContentType,
  ProductContentType,
  StandardContentType,
  StartContentType,
  ArticleContentType,
  ButtonContentType,
  ContactContentType,
  EditorialContentType,
  NewsEventsListContentType,
  NoticeContentType,
  SEOContentType,
  TeaserContentType,
  TeaserCardContract,
]

// Display templates to register
export const displayTemplates = [
  NoticeDisplayTemplate,
  TeaserDisplayTemplate,
];

// React components by content type key
export const components = {
  'News': NewsComponent,
  'Product': ProductComponent,
  'Standard': { default: StandardComponent, tags: StandardComponentTags },
  'Start': StartComponent,
  'Article': ArticleComponent,
  'Button': ButtonComponent,
  'Contact': ContactComponent,
  'Editorial': EditorialComponent,
  'NewsEventsList': NewsEventsListComponent,
  'Notice': NoticeComponent,
  'Teaser': TeaserComponent,
};

// Initialize registries. `extraComponents` adds or overrides components, such as ones without a content type.
export function initRegistry(
  extraComponents: Record<string, ComponentType<any> | { default?: ComponentType<any>; tags: Record<string, ComponentType<any>> }> = {},
) {
  initContentTypeRegistry(contentTypes);
  initDisplayTemplateRegistry(displayTemplates);
  initReactComponentRegistry({ resolver: { ...components, ...extraComponents } });
}
