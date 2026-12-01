// @generated – do not edit

import { BlankExperienceContentType, BlankSectionContentType, initContentTypeRegistry, initDisplayTemplateRegistry } from '@optimizely/cms-sdk';
import type { ComponentType } from 'react';
import { initReactComponentRegistry } from '@optimizely/cms-sdk/react/server';
import { EventCardsListContentType } from '../components/blocks/EventCardsList';
import { EyebrowComponent } from '../components/blocks/Eyebrow';
import { NewsEventsListContentType } from '../components/blocks/NewsEventsList';
import { ButtonComponent, ButtonDisplayTemplate } from '../components/elements/Button';
import { EventCardComponent } from '../components/elements/EventCard';
import { HeadingComponent, HeadingDisplayTemplate } from '../components/elements/Heading';
import { HorizontalRulerComponent } from '../components/elements/HorizontalRuler';
import { ImageComponent } from '../components/elements/Image';
import { ImageCardComponent } from '../components/elements/ImageCard';
import { RichTextComponent } from '../components/elements/RichText';
import { TeaserCardComponent } from '../components/elements/TeaserCardComponent';
import { VideoComponent } from '../components/elements/Video';
import { NewsPage } from '../components/pages/News';
import { ProductPage } from '../components/pages/Product';
import { StandardPage } from '../components/pages/Standard';
import { StartPage } from '../components/pages/Start';
import { SectionDisplayTemplate, RowDisplayTemplate, ColumnDisplayTemplate, ColumnCardDisplayTemplate } from '../components/sections/DisplayTemplates';
import { HeroSection } from '../components/sections/Hero';
import EventCardsListComponent from '../components/blocks/EventCardsList';
import EyebrowComponentComponent from '../components/blocks/Eyebrow';
import NewsEventsListComponent from '../components/blocks/NewsEventsList';
import ButtonComponentComponent from '../components/elements/Button';
import EventCardComponentComponent from '../components/elements/EventCard';
import HeadingComponentComponent from '../components/elements/Heading';
import HorizontalRulerComponentComponent from '../components/elements/HorizontalRuler';
import ImageComponentComponent from '../components/elements/Image';
import ImageCardComponentComponent from '../components/elements/ImageCard';
import RichTextComponentComponent from '../components/elements/RichText';
import TeaserCardComponentComponent from '../components/elements/TeaserCardComponent';
import VideoComponentComponent from '../components/elements/Video';
import NewsPageComponent from '../components/pages/News';
import ProductPageComponent from '../components/pages/Product';
import StandardPageComponent from '../components/pages/Standard';
import StartPageComponent from '../components/pages/Start';
import HeroSectionComponent from '../components/sections/Hero';

// Content types to register
export const contentTypes = [
  BlankExperienceContentType,
  BlankSectionContentType,
  EventCardsListContentType,
  EyebrowComponent,
  NewsEventsListContentType,
  ButtonComponent,
  EventCardComponent,
  HeadingComponent,
  HorizontalRulerComponent,
  ImageComponent,
  ImageCardComponent,
  RichTextComponent,
  TeaserCardComponent,
  VideoComponent,
  NewsPage,
  ProductPage,
  StandardPage,
  StartPage,
  HeroSection,
]

// Display templates to register
export const displayTemplates = [
  ButtonDisplayTemplate,
  HeadingDisplayTemplate,
  SectionDisplayTemplate,
  RowDisplayTemplate,
  ColumnDisplayTemplate,
  ColumnCardDisplayTemplate,
];

// React components by content type key
export const components = {
  'EventCardsList': EventCardsListComponent,
  'EyebrowComponent': EyebrowComponentComponent,
  'NewsEvents': NewsEventsListComponent,
  'ButtonElement': ButtonComponentComponent,
  'EventCardComponent': EventCardComponentComponent,
  'HeadingElement': HeadingComponentComponent,
  'HorizontalRulerElement': HorizontalRulerComponentComponent,
  'ImageElement': ImageComponentComponent,
  'ImageCardElement': ImageCardComponentComponent,
  'RichTextElement': RichTextComponentComponent,
  'TeaserCardComponent': TeaserCardComponentComponent,
  'VideoElement': VideoComponentComponent,
  'NewsPage': NewsPageComponent,
  'ProductPage': ProductPageComponent,
  'StandardPage': StandardPageComponent,
  'StartPage': StartPageComponent,
  'HeroSection': HeroSectionComponent,
};

// Initialize registries. `extraComponents` adds or overrides components, such as ones without a content type.
export function initRegistry(
  extraComponents: Record<string, ComponentType<any> | { default?: ComponentType<any>; tags: Record<string, ComponentType<any>> }> = {},
) {
  initContentTypeRegistry(contentTypes);
  initDisplayTemplateRegistry(displayTemplates);
  initReactComponentRegistry({ resolver: { ...components, ...extraComponents } });
}
