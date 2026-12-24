import * as stylex from "@stylexjs/stylex";
import { type FC, type ReactNode, useState } from "react";

const styles = stylex.create({
  visualizer: {
    width: "100%",
    marginTop: "1em",
    borderTopWidth: "1px",
    borderTopStyle: "dashed",
    borderTopColor: "lightgray",
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
  },
});

export const VisualizerToggle: FC<{ readonly children: ReactNode }> = ({
  children,
}) => {
  const [visible, setVisible] = useState(true);
  return (
    <div {...stylex.props(styles.visualizer)}>
      <label>
        <input
          type="checkbox"
          checked={visible}
          onChange={(event) => setVisible(event.target.checked)}
        />
        &nbsp; Show visualizer
      </label>
      {visible && children}
    </div>
  );
};
