import type { Hook } from '@oclif/core';

/** Prints the logo before the help output. */
const hook: Hook<'init'> = async function (opts) {
  // Only show logo for help command or when --help flag is used
  const shouldShowLogo =
    opts.id === 'help' ||
    process.argv.includes('--help') ||
    process.argv.includes('-h') ||
    process.argv.length === 2; // No args provided

  if (shouldShowLogo) {
    console.log('');
    console.log(
      '   ██████╗ ██████╗ ████████╗██╗███╗   ███╗██╗███████╗███████╗██╗   ██╗   ██╗',
    );
    console.log(
      '  ██╔═══██╗██╔══██╗╚══██╔══╝██║████╗ ████║██║╚══███╔╝██╔════╝██║   ╚██╗ ██╔╝',
    );
    console.log(
      '  ██║   ██║██████╔╝   ██║   ██║██╔████╔██║██║  ███╔╝ █████╗  ██║    ╚████╔╝ ',
    );
    console.log(
      '  ██║   ██║██╔═══╝    ██║   ██║██║╚██╔╝██║██║ ███╔╝  ██╔══╝  ██║     ╚██╔╝  ',
    );
    console.log(
      '  ╚██████╔╝██║        ██║   ██║██║ ╚═╝ ██║██║███████╗███████╗███████╗██╔╝   ',
    );
    console.log(
      '   ╚═════╝ ╚═╝        ╚═╝   ╚═╝╚═╝     ╚═╝╚═╝╚══════╝╚══════╝╚══════╝╚═╝    ',
    );
    console.log('');
    console.log('                         CMS CLI');
    console.log('                 Code-first content modeling\n');
  }
};

export default hook;
