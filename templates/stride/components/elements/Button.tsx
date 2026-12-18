import { ContentProps, contentType, displayTemplate } from '@optimizely/cms-sdk';
import { CmsField } from '../shared/CmsField';
import Link from 'next/link';
import { cn } from '../../lib/utils';

export const ButtonComponent = contentType({
  key: 'ButtonElement',
  baseType: '_component',
  compositionBehaviors: ['elementEnabled'],
  displayName: 'Button',
  description: 'Button element.',
  annotations: {
    instructions:
      'Use for a single call-to-action link. Keep the label to four words or fewer. Never place more than one per section.',
    labels: { role: 'block', intent: ['convert'], contentType: ['link'] },
  },
  properties: {
    label: {
      type: 'string',
      displayName: 'Label',
      isLocalized: true,
      sortOrder: 1,
      // What a preview shows before an editor has authored one.
      mock: 'Click me',
    },
    link: {
      type: 'url',
      displayName: 'Link',
      sortOrder: 2,
    },
  },
});

export const ButtonDisplayTemplate = displayTemplate({
  key: 'ButtonStyles',
  isDefault: true,
  displayName: 'Button styles',
  contentType: 'ButtonElement',
  settings: {
    variant: {
      editor: 'variant',
      sortOrder: 1,
      displayName: 'Variant',
      choices: {
        default: { displayName: 'Default', sortOrder: 1 },
        primary: { displayName: 'Primary', sortOrder: 2 },
        outline: { displayName: 'Outline', sortOrder: 3 },
      },
    },
  },
});

const variants = {
  default: 'border-2 border-key1 bg-key1 text-foreground-inverted',
  primary: 'border-2 border-key1 bg-key1 text-foreground-inverted',
  outline: 'border-2 border-foreground text-foreground ',
};

type ButtonComponentProps = {
  content: ContentProps<typeof ButtonComponent>;
  displaySettings?: ContentProps<typeof ButtonDisplayTemplate>;
};

export default function Button({ content, displaySettings }: ButtonComponentProps) {
  const variant = displaySettings?.variant ?? 'default';

  return (
    <CmsField content={content} field={c => c.label}>
      <Link
        href={content.link?.default ?? '#'}
        className={cn(
          'cursor-pointer box-border rounded-md inline-flex hover:-translate-y-0.5 hover:duration-100 items-center justify-center px-6 py-3 text-sm font-semibold transition-colors duration-200 uppercase tracking-wider mt-3',
          variants[variant],
        )}
      >
        {content.label}
      </Link>
    </CmsField>
  );
}
