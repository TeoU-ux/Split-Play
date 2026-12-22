interface Props {
  html: string;
  title: string;
}

export function CustomSandboxGame({ html, title }: Props) {
  return (
    <iframe
      title={`${title} sandbox`}
      sandbox="allow-scripts"
      srcDoc={html}
      className="w-full h-full border-0 bg-white block"
    />
  );
}
