import { Button, Group, Stack, Tabs, Text, Title } from '@mantine/core';
import type { LeaderboardCar } from '../formula/leaderboard-field';
import type { InputUse } from '../model/input-finder';
import { CarsTab } from './CarsTab';
import { InputRow } from './InputRow';
import { groupInputs } from './input-groups';
import {
  currentValue,
  NO_SET_VALUES,
  resetTestValue,
  setTestValue,
  type SetValues,
} from './test-values';

interface Props {
  inputs: readonly InputUse[];
  values: SetValues;
  onChange: (values: SetValues) => void;
  field: readonly LeaderboardCar[];
  onFieldChange: (field: readonly LeaderboardCar[]) => void;
}

/** The values SimHub would provide, set by hand; one tab per kind of value. */
export function TestValuesPanel({ inputs, values, onChange, field, onFieldChange }: Props) {
  return (
    <Tabs defaultValue="inputs" keepMounted={false}>
      <Tabs.List>
        <Tabs.Tab value="inputs">Inputs</Tabs.Tab>
        <Tabs.Tab value="cars">Cars</Tabs.Tab>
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
    </Tabs>
  );
}
