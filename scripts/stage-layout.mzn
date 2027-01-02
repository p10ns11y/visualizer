% Stage layout model. Integer and boolean variables only.
% Globals allowed later: cumulative, disjunctive. This model uses linear
% integer constraints for fit and non-overlap so Pumpkin can run it.
% Header and dock heights come from the generator chrome inputs, measured
% from AppShell min-h-9 / touch min-h-11 and the board dock box.

int: n;
int: n_stages;
int: n_slots;
int: vp_w;
int: vp_h;
int: dyn_cap;
int: shift_penalty;

array[1..n] of int: priority;
array[1..n] of bool: is_static;
array[1..n] of bool: is_dynamic;
array[1..n] of int: min_w;
array[1..n] of int: min_h;
array[1..n] of int: home_slot;
array[1..n_stages, 1..n] of bool: required;

array[1..n_slots] of int: slot_x;
array[1..n_slots] of int: slot_y;
array[1..n_slots] of int: slot_w;
array[1..n_slots] of int: slot_h;

array[1..n_stages, 1..n] of var bool: mount;
array[1..n_stages, 1..n] of var 1..n_slots: slot;
array[1..n_stages, 1..n] of var 0..vp_w: x;
array[1..n_stages, 1..n] of var 0..vp_h: y;
array[1..n_stages, 1..n] of var 0..vp_w: w;
array[1..n_stages, 1..n] of var 0..vp_h: h;

% Required components stay mounted.
constraint forall(s in 1..n_stages, c in 1..n) (
  required[s, c] -> mount[s, c]
);

% Placement follows the chosen slot. Unmounted components collapse to a point.
constraint forall(s in 1..n_stages, c in 1..n) (
  if mount[s, c] then
    x[s, c] = slot_x[slot[s, c]] /\
    y[s, c] = slot_y[slot[s, c]] /\
    w[s, c] = slot_w[slot[s, c]] /\
    h[s, c] = slot_h[slot[s, c]] /\
    w[s, c] >= min_w[c] /\
    h[s, c] >= min_h[c]
  else
    x[s, c] = 0 /\ y[s, c] = 0 /\ w[s, c] = 0 /\ h[s, c] = 0
  endif
);

% Everything mounted fits the viewport.
constraint forall(s in 1..n_stages, c in 1..n) (
  x[s, c] + w[s, c] <= vp_w /\
  y[s, c] + h[s, c] <= vp_h
);

% No overlap: decompose 2D non-overlap into linear integer inequalities.
constraint forall(s in 1..n_stages, c1 in 1..n, c2 in 1..n where c1 < c2) (
  mount[s, c1] /\ mount[s, c2] ->
    x[s, c1] + w[s, c1] <= x[s, c2] \/
    x[s, c2] + w[s, c2] <= x[s, c1] \/
    y[s, c1] + h[s, c1] <= y[s, c2] \/
    y[s, c2] + h[s, c2] <= y[s, c1]
);

% Calm surface: visible dynamic elements stay under the cap.
constraint forall(s in 1..n_stages) (
  sum(c in 1..n) (bool2int(mount[s, c] /\ is_dynamic[c])) <= dyn_cap
);

% Static elements keep their home slot, and the same slot across stages.
constraint forall(c in 1..n where is_static[c], s in 1..n_stages) (
  slot[s, c] = home_slot[c]
);
constraint forall(c in 1..n where is_static[c], s in 2..n_stages) (
  slot[s, c] = slot[1, c] /\ mount[s, c] = mount[1, c]
);

% Dynamic panels use the side slots only.
constraint forall(c in 1..n where is_dynamic[c], s in 1..n_stages) (
  slot[s, c] = 2 \/ slot[s, c] = 4
);

var int: score =
  sum(s in 1..n_stages, c in 1..n) (priority[c] * bool2int(mount[s, c]))
  - shift_penalty * sum(c in 1..n where is_dynamic[c], s in 2..n_stages) (
      bool2int(slot[s, c] != slot[1, c] \/ mount[s, c] != mount[1, c])
    );

solve maximize score;
