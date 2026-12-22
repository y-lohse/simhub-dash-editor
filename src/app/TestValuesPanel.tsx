import { Button, Group, Stack, Tabs, Text, Title } from '@mantine/core';
import type { ReactNode } from 'react';
import type { LeaderboardCar } from '../formula/leaderboard-field';
import type { InputUse } from '../model/input-finder';
import type { HardwareField } from './hardware-values';
import { CarsTab } from './CarsTab';
import { InputRow } from './InputRow';
import { groupInputs } from './input-groups';
import { OtherTab } from './OtherTab';
import {
  currentValue,
  NO_SET_VALUES,
  resetTestValue,
  setTestValue,
  type SetValues,
} from './test-values';
import type { VariableGroup } from './variable-display';

interface Props {
  inputs: readonly InputUse[];
  values: SetValues;
  onChange: (values: SetValues) => void;
  hardware: readonly HardwareField[];
  /** By hardware call key. */
  hardwareValues: SetValues;
  onHardwareChange: (values: SetValues) => void;
  variables: readonly VariableGroup[] | null;
  field: readonly LeaderboardCar[];
  onFieldChange: (field: readonly LeaderboardCar[]) => void;
  tab: string | null;
  onTabChange: (tab: string | null) => void;
  inspector: ReactNode;
}

/** The values SimHub would provide, set by hand; one tab per kind of value. */
export function TestValuesPanel({
  inputs,
  values,
  onChange,
  hardware,
  hardwareValues,
  onHardwareChange,
  variables,
  field,
  onFieldChange,
  tab,
  onTabChange,
  inspector,
}: Props) {
  return (
    <Tabs value={tab} onChange={onTabChange} keepMounted={false}>
      <Tabs.List>
        <Tabs.Tab value="inputs">Inputs</Tabs.Tab>
        <Tabs.Tab value="cars">Cars</Tabs.Tab>
        <Tabs.Tab value="other">Other</Tabs.Tab>
        <Tabs.Tab value="inspector">Inspector</Tabs.Tab>
      </Tabs.List>
      <Tabs.Panel value="inputs" pt="sm">
        {inputs.length === 0 ? (
          <Text size="sm">This dashboard reads no inputs.</Text>
        ) : (
          <Stack gap="md">
            <Group justify="flex-end">
              <Button
                size="xs"
                variant="light"
                disabled={values.size === 0}
                onClick={() => {
                  onChange(NO_SET_VALUES);
                }}
              >
                Reset all
              </Button>
            </Group>
            {groupInputs(inputs).map((group) => (
              <section key={group.name} aria-label={group.name}>
                <Title order={4} mb="xs">
                  {group.name}
                </Title>
                <Stack gap="sm">
                  {group.inputs.map((input) => (
                    <InputRow
                      key={input.name}
                      input={input}
                      value={currentValue(input, values)}
                      isSet={values.has(input.name)}
                      onChange={(value) => {
                        onChange(setTestValue(values, input.name, value));
                      }}
                      onReset={() => {
                        onChange(resetTestValue(values, input.name));
                      }}
                    />
                  ))}
                </Stack>
              </section>
            ))}
          </Stack>
        )}
      </Tabs.Panel>
      <Tabs.Panel value="cars" pt="sm">
        <CarsTab field={field} onChange={onFieldChange} />
      </Tabs.Panel>
      <Tabs.Panel value="other" pt="sm">
        <OtherTab
          hardware={hardware}
          values={hardwareValues}
          onChange={onHardwareChange}
          variables={variables}
        />
      </Tabs.Panel>
      <Tabs.Panel value="inspector" pt="sm">
        {inspector}
      </Tabs.Panel>
    </Tabs>
  );
}
