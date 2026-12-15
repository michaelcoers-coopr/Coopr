// The former SDK-wide preview channel is incompatible with the new native modules.
console.error('preview:publish is disabled. A compatible binary and separate release approval are required.');
process.exitCode = 1;
