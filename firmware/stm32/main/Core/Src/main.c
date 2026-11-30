/* USER CODE BEGIN Header */
/**
 ******************************************************************************
 * @file           : main.c
 * @brief          : Main program body
 ******************************************************************************
 * @attention
 *
 * Copyright (c) 2026 STMicroelectronics.
 * All rights reserved.
 *
 * This software is licensed under terms that can be found in the LICENSE file
 * in the root directory of this software component.
 * If no LICENSE file comes with this software, it is provided AS-IS.
 *
 ******************************************************************************
 */
/* USER CODE END Header */
/* Includes ------------------------------------------------------------------*/
#include "main.h"

/* Private includes ----------------------------------------------------------*/
/* USER CODE BEGIN Includes */
#include <stdio.h>
#include <string.h>
#include <stdlib.h>
/* USER CODE END Includes */

/* Private typedef -----------------------------------------------------------*/
/* USER CODE BEGIN PTD */
typedef struct {
	uint8_t seconds;
	uint8_t minutes;
	uint8_t hours;
	uint8_t date;
	uint8_t month;
	uint8_t day;
	uint16_t year;
} DS1302_Time;
/* USER CODE END PTD */

/* Private define ------------------------------------------------------------*/
/* USER CODE BEGIN PD */
#define DS1302_CLK_PIN  DS1302_CLK_Pin
#define DS1302_CLK_PORT DS1302_CLK_GPIO_Port

#define DS1302_DAT_PIN  DS1302_DAT_Pin
#define DS1302_DAT_PORT DS1302_DAT_GPIO_Port

#define DS1302_RST_PIN  DS1302_RST_Pin
#define DS1302_RST_PORT DS1302_RST_GPIO_Port
/* USER CODE END PD */

/* Private macro -------------------------------------------------------------*/
/* USER CODE BEGIN PM */

/* USER CODE END PM */

/* Private variables ---------------------------------------------------------*/
ADC_HandleTypeDef hadc1;
DMA_HandleTypeDef hdma_adc1;

TIM_HandleTypeDef htim2;

UART_HandleTypeDef huart1;
UART_HandleTypeDef huart2;

/* USER CODE BEGIN PV */
// ==================== 1. UART & NodeMCU Communication ====================
char uart_buf[128];
uint8_t esp_rx_data = 0;
uint32_t last_esp_rtc_tick = 0;
uint32_t last_esp_joy_tick = 0;

// ==================== 2. RTC (DS1302) ====================
DS1302_Time myTime;
uint32_t last_heartbeat_tick = 0;

// ==================== 3. Joystick (KY-023) ====================
uint32_t joy_adc[2]; // joy_adc[0] = X, joy_adc[1] = Y
uint32_t last_x = 0, last_y = 0;
uint32_t last_joy_tick = 0;

uint8_t last_sw_state = GPIO_PIN_SET;
uint8_t last_sw = 0;
uint32_t last_sw_tick = 0;

// ==================== 4. Buzzer & Music (KY-006) ====================
volatile uint8_t play_cmd = 0; // 1 = Pass, 2 = Fail

// Octave 5 : C5, D5, E5, F5, G5, A5, B5
#define NOTE_C5  523
#define NOTE_D5  587
#define NOTE_E5  659
#define NOTE_F5  698
#define NOTE_G5  784
#define NOTE_A5  880
#define NOTE_B5  988

// Octave 6 : C6, D6, E6, G6
#define NOTE_C6  1047
#define NOTE_D6  1175
#define NOTE_E6  1319
#define NOTE_G6  1568

// Low Note
#define NOTE_G3  196
#define NOTE_C4  262
#define NOTE_DS4 311

// Pass
uint32_t pass_notes[] = { NOTE_E5, NOTE_G5, NOTE_E6, NOTE_C6, NOTE_D6, NOTE_G6 };
uint32_t pass_times[] = { 90, 90, 90, 90, 90, 220 };

// Fail
uint32_t fail_notes[] = { NOTE_DS4, NOTE_D5, NOTE_C4, NOTE_G3 };
uint32_t fail_times[] = { 140, 140, 140, 350 };
/* USER CODE END PV */

/* Private function prototypes -----------------------------------------------*/
void SystemClock_Config(void);
static void MX_GPIO_Init(void);
static void MX_DMA_Init(void);
static void MX_USART2_UART_Init(void);
static void MX_TIM2_Init(void);
static void MX_ADC1_Init(void);
static void MX_USART1_UART_Init(void);
/* USER CODE BEGIN PFP */
void DS1302_Init(void);
void DS1302_SetTime(DS1302_Time *t);
void DS1302_GetTime(DS1302_Time *t);
uint8_t decToBcd(uint8_t val);
uint8_t bcdToDec(uint8_t val);
/* USER CODE END PFP */

/* Private user code ---------------------------------------------------------*/
/* USER CODE BEGIN 0 */
void Play_Tone(uint32_t frequency, uint32_t duration_ms) {
	if (frequency == 0) {
		__HAL_TIM_SET_COMPARE(&htim2, TIM_CHANNEL_1, 0);
	} else {
		uint32_t timer_clock = 1000000;
		uint32_t arr_value = (timer_clock / frequency) - 1;

		__HAL_TIM_SET_AUTORELOAD(&htim2, arr_value);
		__HAL_TIM_SET_COMPARE(&htim2, TIM_CHANNEL_1, (arr_value + 1) / 2);
		__HAL_TIM_SET_COUNTER(&htim2, 0);
	}

	HAL_Delay(duration_ms);
}

void play_pass(void) {
	uint32_t len = sizeof(pass_notes) / sizeof(pass_notes[0]);
	for (uint32_t i = 0; i < len; ++i) {
		Play_Tone(pass_notes[i], pass_times[i]);
	}
	Play_Tone(0, 0);
}

void play_fail(void) {
	uint32_t len = sizeof(fail_notes) / sizeof(fail_notes[0]);
	for (uint32_t i = 0; i < len; ++i) {
		Play_Tone(fail_notes[i], fail_times[i]);
		Play_Tone(0, 25);
	}
	Play_Tone(0, 0);
}

uint8_t decToBcd(uint8_t val) {
	return ((val / 10) << 4) | (val % 10);
}
uint8_t bcdToDec(uint8_t val) {
	return ((val >> 4) * 10) + (val & 0x0F);
}

static void DS1302_DAT_Output(void) {
	GPIO_InitTypeDef GPIO_InitStruct = { 0 };
	GPIO_InitStruct.Pin = DS1302_DAT_PIN;
	GPIO_InitStruct.Mode = GPIO_MODE_OUTPUT_PP;
	GPIO_InitStruct.Pull = GPIO_NOPULL;
	GPIO_InitStruct.Speed = GPIO_SPEED_FREQ_LOW;
	HAL_GPIO_Init(DS1302_DAT_PORT, &GPIO_InitStruct);
}

static void DS1302_DAT_Input(void) {
	GPIO_InitTypeDef GPIO_InitStruct = { 0 };
	GPIO_InitStruct.Pin = DS1302_DAT_PIN;
	GPIO_InitStruct.Mode = GPIO_MODE_INPUT;
	GPIO_InitStruct.Pull = GPIO_PULLUP;
	HAL_GPIO_Init(DS1302_DAT_PORT, &GPIO_InitStruct);
}

void DS1302_WriteByte(uint8_t data) {
	DS1302_DAT_Output();
	for (int i = 0; i < 8; i++) {
		HAL_GPIO_WritePin(DS1302_CLK_PORT, DS1302_CLK_PIN, GPIO_PIN_RESET);
		HAL_GPIO_WritePin(DS1302_DAT_PORT, DS1302_DAT_PIN,
				(data & (1 << i)) ? GPIO_PIN_SET : GPIO_PIN_RESET);
		for (volatile int d = 0; d < 10; d++)
			;
		HAL_GPIO_WritePin(DS1302_CLK_PORT, DS1302_CLK_PIN, GPIO_PIN_SET);
		for (volatile int d = 0; d < 10; d++)
			;
	}
}

uint8_t DS1302_ReadByte(void) {
	uint8_t data = 0;
	DS1302_DAT_Input();
	for (int i = 0; i < 8; i++) {
		HAL_GPIO_WritePin(DS1302_CLK_PORT, DS1302_CLK_PIN, GPIO_PIN_SET);
		for (volatile int d = 0; d < 10; d++)
			;
		HAL_GPIO_WritePin(DS1302_CLK_PORT, DS1302_CLK_PIN, GPIO_PIN_RESET);
		for (volatile int d = 0; d < 10; d++)
			;
		if (HAL_GPIO_ReadPin(DS1302_DAT_PORT, DS1302_DAT_PIN) == GPIO_PIN_SET) {
			data |= (1 << i);
		}
	}
	return data;
}

void DS1302_WriteReg(uint8_t reg, uint8_t val) {
	HAL_GPIO_WritePin(DS1302_RST_PORT, DS1302_RST_PIN, GPIO_PIN_SET);
	DS1302_WriteByte(reg);
	DS1302_WriteByte(val);
	HAL_GPIO_WritePin(DS1302_RST_PORT, DS1302_RST_PIN, GPIO_PIN_RESET);
}

uint8_t DS1302_ReadReg(uint8_t reg) {
	uint8_t val;
	HAL_GPIO_WritePin(DS1302_RST_PORT, DS1302_RST_PIN, GPIO_PIN_SET);
	DS1302_WriteByte(reg);
	val = DS1302_ReadByte();
	HAL_GPIO_WritePin(DS1302_RST_PORT, DS1302_RST_PIN, GPIO_PIN_RESET);
	return val;
}

void DS1302_Init(void) {
	HAL_GPIO_WritePin(DS1302_RST_PORT, DS1302_RST_PIN, GPIO_PIN_RESET);
	HAL_GPIO_WritePin(DS1302_CLK_PORT, DS1302_CLK_PIN, GPIO_PIN_RESET);
	DS1302_WriteReg(0x8E, 0x00); // ปลดล็อก Write Protect
}

void DS1302_SetTime(DS1302_Time *t) {
	DS1302_WriteReg(0x8E, 0x00);
	DS1302_WriteReg(0x80, decToBcd(t->seconds));
	DS1302_WriteReg(0x82, decToBcd(t->minutes));
	DS1302_WriteReg(0x84, decToBcd(t->hours));
	DS1302_WriteReg(0x86, decToBcd(t->date));
	DS1302_WriteReg(0x88, decToBcd(t->month));
	DS1302_WriteReg(0x8A, decToBcd(t->day));
	DS1302_WriteReg(0x8C, decToBcd(t->year % 100));
	DS1302_WriteReg(0x8E, 0x80);
}

void DS1302_GetTime(DS1302_Time *t) {
	t->seconds = bcdToDec(DS1302_ReadReg(0x81) & 0x7F);
	t->minutes = bcdToDec(DS1302_ReadReg(0x83) & 0x7F);
	t->hours = bcdToDec(DS1302_ReadReg(0x85) & 0x3F);
	t->date = bcdToDec(DS1302_ReadReg(0x87) & 0x3F);
	t->month = bcdToDec(DS1302_ReadReg(0x89) & 0x1F);
	t->day = bcdToDec(DS1302_ReadReg(0x8B) & 0x07);
	t->year = 2000 + bcdToDec(DS1302_ReadReg(0x8D));
}
/* USER CODE END 0 */

/**
 * @brief  The application entry point.
 * @retval int
 */
int main(void) {

	/* USER CODE BEGIN 1 */

	/* USER CODE END 1 */

	/* MCU Configuration--------------------------------------------------------*/

	/* Reset of all peripherals, Initializes the Flash interface and the Systick. */
	HAL_Init();

	/* USER CODE BEGIN Init */

	/* USER CODE END Init */

	/* Configure the system clock */
	SystemClock_Config();

	/* USER CODE BEGIN SysInit */

	/* USER CODE END SysInit */

	/* Initialize all configured peripherals */
	MX_GPIO_Init();
	MX_DMA_Init();
	MX_USART2_UART_Init();
	MX_TIM2_Init();
	MX_ADC1_Init();
	MX_USART1_UART_Init();
	/* USER CODE BEGIN 2 */
	HAL_TIM_PWM_Start(&htim2, TIM_CHANNEL_1);
	__HAL_TIM_SET_COMPARE(&htim2, TIM_CHANNEL_1, 0);

	HAL_ADC_Start_DMA(&hadc1, joy_adc, 2);
	DS1302_Init();

	HAL_UART_Receive_IT(&huart1, &esp_rx_data, 1);
	/*
	 * For screen testing
	 * HAL_UART_Receive_IT(&huart2, &esp_rx_data, 1);
	 */
	sprintf(uart_buf,
			"=== System Ready (Debug: UART2 | NodeMCU: UART1) ===\r\n");
	HAL_UART_Transmit(&huart2, (uint8_t*) uart_buf, strlen(uart_buf),
	HAL_MAX_DELAY);
	/* USER CODE END 2 */

	/* Infinite loop */
	/* USER CODE BEGIN WHILE */
	while (1) {
		/* USER CODE END WHILE */

		/* USER CODE BEGIN 3 */
		uint32_t current_tick = HAL_GetTick();

		// 1. Play the sound according to NodeMCU input ('P' or 'F')
		if (play_cmd == 1) {
			play_pass();
			sprintf(uart_buf, "[Cloud Command] Played Pass\r\n");
			HAL_UART_Transmit(&huart2, (uint8_t*) uart_buf, strlen(uart_buf),
			HAL_MAX_DELAY);
			play_cmd = 0;
		} else if (play_cmd == 2) {
			play_fail();
			sprintf(uart_buf, "[Cloud Command] Played Fail\r\n");
			HAL_UART_Transmit(&huart2, (uint8_t*) uart_buf, strlen(uart_buf),
			HAL_MAX_DELAY);
			play_cmd = 0;
		}

		// 2. Send current time to NodeMCU every 1 second has passed (*format* T:YYYY-MM-DD HH:MM:SS)
		if (current_tick - last_esp_rtc_tick >= 1000) {
			last_esp_rtc_tick = current_tick;
			DS1302_GetTime(&myTime);

			sprintf(uart_buf, "T:%04d-%02d-%02d %02d:%02d:%02d\n", myTime.year,
					myTime.month, myTime.date, myTime.hours, myTime.minutes,
					myTime.seconds);
			HAL_UART_Transmit(&huart1, (uint8_t*) uart_buf, strlen(uart_buf),
					100);
		}

		// 3. Send Joystick value to NodeMCU every 150 milliseconds *only when the value change* (*format* J:X,Y,SW)
		if (current_tick - last_esp_joy_tick >= 150) {
			last_esp_joy_tick = current_tick;

			uint32_t x = joy_adc[0];
			uint32_t y = joy_adc[1];
			uint8_t sw =
					(HAL_GPIO_ReadPin(JOY_SW_GPIO_Port, JOY_SW_Pin)
							== GPIO_PIN_RESET) ? 1 : 0;

			if (abs((int) x - (int) last_x) > 50
					|| abs((int) y - (int) last_y) > 50 || sw != last_sw) {
				last_x = x;
				last_y = y;
				last_sw = sw;

				sprintf(uart_buf, "J:%lu,%lu,%d\n", x, y, sw);
				HAL_UART_Transmit(&huart1, (uint8_t*) uart_buf,
						strlen(uart_buf), 100);
			}
		}

		// 4. [Debug] RTC Heartbeat to huart2 every 10 seconds
		if (current_tick - last_heartbeat_tick >= 10000) {
			last_heartbeat_tick = current_tick;
			DS1302_GetTime(&myTime);

			sprintf(uart_buf,
					"[RTC Heartbeat] %04d-%02d-%02d %02d:%02d:%02d\r\n",
					myTime.year, myTime.month, myTime.date, myTime.hours,
					myTime.minutes, myTime.seconds);
			HAL_UART_Transmit(&huart2, (uint8_t*) uart_buf, strlen(uart_buf),
			HAL_MAX_DELAY);
		}
	}
	/* USER CODE END 3 */
}

/**
 * @brief System Clock Configuration
 * @retval None
 */
void SystemClock_Config(void) {
	RCC_OscInitTypeDef RCC_OscInitStruct = { 0 };
	RCC_ClkInitTypeDef RCC_ClkInitStruct = { 0 };

	/** Configure the main internal regulator output voltage
	 */
	__HAL_RCC_PWR_CLK_ENABLE();
	__HAL_PWR_VOLTAGESCALING_CONFIG(PWR_REGULATOR_VOLTAGE_SCALE1);

	/** Initializes the RCC Oscillators according to the specified parameters
	 * in the RCC_OscInitTypeDef structure.
	 */
	RCC_OscInitStruct.OscillatorType = RCC_OSCILLATORTYPE_HSI;
	RCC_OscInitStruct.HSIState = RCC_HSI_ON;
	RCC_OscInitStruct.HSICalibrationValue = RCC_HSICALIBRATION_DEFAULT;
	RCC_OscInitStruct.PLL.PLLState = RCC_PLL_ON;
	RCC_OscInitStruct.PLL.PLLSource = RCC_PLLSOURCE_HSI;
	RCC_OscInitStruct.PLL.PLLM = 16;
	RCC_OscInitStruct.PLL.PLLN = 336;
	RCC_OscInitStruct.PLL.PLLP = RCC_PLLP_DIV4;
	RCC_OscInitStruct.PLL.PLLQ = 4;
	if (HAL_RCC_OscConfig(&RCC_OscInitStruct) != HAL_OK) {
		Error_Handler();
	}

	/** Initializes the CPU, AHB and APB buses clocks
	 */
	RCC_ClkInitStruct.ClockType = RCC_CLOCKTYPE_HCLK | RCC_CLOCKTYPE_SYSCLK
			| RCC_CLOCKTYPE_PCLK1 | RCC_CLOCKTYPE_PCLK2;
	RCC_ClkInitStruct.SYSCLKSource = RCC_SYSCLKSOURCE_PLLCLK;
	RCC_ClkInitStruct.AHBCLKDivider = RCC_SYSCLK_DIV1;
	RCC_ClkInitStruct.APB1CLKDivider = RCC_HCLK_DIV2;
	RCC_ClkInitStruct.APB2CLKDivider = RCC_HCLK_DIV1;

	if (HAL_RCC_ClockConfig(&RCC_ClkInitStruct, FLASH_LATENCY_2) != HAL_OK) {
		Error_Handler();
	}
}

/**
 * @brief ADC1 Initialization Function
 * @param None
 * @retval None
 */
static void MX_ADC1_Init(void) {

	/* USER CODE BEGIN ADC1_Init 0 */

	/* USER CODE END ADC1_Init 0 */

	ADC_ChannelConfTypeDef sConfig = { 0 };

	/* USER CODE BEGIN ADC1_Init 1 */

	/* USER CODE END ADC1_Init 1 */

	/** Configure the global features of the ADC (Clock, Resolution, Data Alignment and number of conversion)
	 */
	hadc1.Instance = ADC1;
	hadc1.Init.ClockPrescaler = ADC_CLOCK_SYNC_PCLK_DIV4;
	hadc1.Init.Resolution = ADC_RESOLUTION_12B;
	hadc1.Init.ScanConvMode = ENABLE;
	hadc1.Init.ContinuousConvMode = ENABLE;
	hadc1.Init.DiscontinuousConvMode = DISABLE;
	hadc1.Init.ExternalTrigConvEdge = ADC_EXTERNALTRIGCONVEDGE_NONE;
	hadc1.Init.ExternalTrigConv = ADC_SOFTWARE_START;
	hadc1.Init.DataAlign = ADC_DATAALIGN_RIGHT;
	hadc1.Init.NbrOfConversion = 2;
	hadc1.Init.DMAContinuousRequests = ENABLE;
	hadc1.Init.EOCSelection = ADC_EOC_SINGLE_CONV;
	if (HAL_ADC_Init(&hadc1) != HAL_OK) {
		Error_Handler();
	}

	/** Configure for the selected ADC regular channel its corresponding rank in the sequencer and its sample time.
	 */
	sConfig.Channel = ADC_CHANNEL_1;
	sConfig.Rank = 1;
	sConfig.SamplingTime = ADC_SAMPLETIME_84CYCLES;
	if (HAL_ADC_ConfigChannel(&hadc1, &sConfig) != HAL_OK) {
		Error_Handler();
	}

	/** Configure for the selected ADC regular channel its corresponding rank in the sequencer and its sample time.
	 */
	sConfig.Channel = ADC_CHANNEL_4;
	sConfig.Rank = 2;
	if (HAL_ADC_ConfigChannel(&hadc1, &sConfig) != HAL_OK) {
		Error_Handler();
	}
	/* USER CODE BEGIN ADC1_Init 2 */

	/* USER CODE END ADC1_Init 2 */

}

/**
 * @brief TIM2 Initialization Function
 * @param None
 * @retval None
 */
static void MX_TIM2_Init(void) {

	/* USER CODE BEGIN TIM2_Init 0 */

	/* USER CODE END TIM2_Init 0 */

	TIM_MasterConfigTypeDef sMasterConfig = { 0 };
	TIM_OC_InitTypeDef sConfigOC = { 0 };

	/* USER CODE BEGIN TIM2_Init 1 */

	/* USER CODE END TIM2_Init 1 */
	htim2.Instance = TIM2;
	htim2.Init.Prescaler = 83;
	htim2.Init.CounterMode = TIM_COUNTERMODE_UP;
	htim2.Init.Period = 499;
	htim2.Init.ClockDivision = TIM_CLOCKDIVISION_DIV1;
	htim2.Init.AutoReloadPreload = TIM_AUTORELOAD_PRELOAD_DISABLE;
	if (HAL_TIM_PWM_Init(&htim2) != HAL_OK) {
		Error_Handler();
	}
	sMasterConfig.MasterOutputTrigger = TIM_TRGO_RESET;
	sMasterConfig.MasterSlaveMode = TIM_MASTERSLAVEMODE_DISABLE;
	if (HAL_TIMEx_MasterConfigSynchronization(&htim2, &sMasterConfig)
			!= HAL_OK) {
		Error_Handler();
	}
	sConfigOC.OCMode = TIM_OCMODE_PWM1;
	sConfigOC.Pulse = 250;
	sConfigOC.OCPolarity = TIM_OCPOLARITY_HIGH;
	sConfigOC.OCFastMode = TIM_OCFAST_DISABLE;
	if (HAL_TIM_PWM_ConfigChannel(&htim2, &sConfigOC, TIM_CHANNEL_1)
			!= HAL_OK) {
		Error_Handler();
	}
	/* USER CODE BEGIN TIM2_Init 2 */

	/* USER CODE END TIM2_Init 2 */
	HAL_TIM_MspPostInit(&htim2);

}

/**
 * @brief USART1 Initialization Function
 * @param None
 * @retval None
 */
static void MX_USART1_UART_Init(void) {

	/* USER CODE BEGIN USART1_Init 0 */

	/* USER CODE END USART1_Init 0 */

	/* USER CODE BEGIN USART1_Init 1 */

	/* USER CODE END USART1_Init 1 */
	huart1.Instance = USART1;
	huart1.Init.BaudRate = 9600;
	huart1.Init.WordLength = UART_WORDLENGTH_8B;
	huart1.Init.StopBits = UART_STOPBITS_1;
	huart1.Init.Parity = UART_PARITY_NONE;
	huart1.Init.Mode = UART_MODE_TX_RX;
	huart1.Init.HwFlowCtl = UART_HWCONTROL_NONE;
	huart1.Init.OverSampling = UART_OVERSAMPLING_16;
	if (HAL_UART_Init(&huart1) != HAL_OK) {
		Error_Handler();
	}
	/* USER CODE BEGIN USART1_Init 2 */

	/* USER CODE END USART1_Init 2 */

}

/**
 * @brief USART2 Initialization Function
 * @param None
 * @retval None
 */
static void MX_USART2_UART_Init(void) {

	/* USER CODE BEGIN USART2_Init 0 */

	/* USER CODE END USART2_Init 0 */

	/* USER CODE BEGIN USART2_Init 1 */

	/* USER CODE END USART2_Init 1 */
	huart2.Instance = USART2;
	huart2.Init.BaudRate = 115200;
	huart2.Init.WordLength = UART_WORDLENGTH_8B;
	huart2.Init.StopBits = UART_STOPBITS_1;
	huart2.Init.Parity = UART_PARITY_NONE;
	huart2.Init.Mode = UART_MODE_TX_RX;
	huart2.Init.HwFlowCtl = UART_HWCONTROL_NONE;
	huart2.Init.OverSampling = UART_OVERSAMPLING_16;
	if (HAL_UART_Init(&huart2) != HAL_OK) {
		Error_Handler();
	}
	/* USER CODE BEGIN USART2_Init 2 */

	/* USER CODE END USART2_Init 2 */

}

/**
 * Enable DMA controller clock
 */
static void MX_DMA_Init(void) {

	/* DMA controller clock enable */
	__HAL_RCC_DMA2_CLK_ENABLE();

	/* DMA interrupt init */
	/* DMA2_Stream0_IRQn interrupt configuration */
	HAL_NVIC_SetPriority(DMA2_Stream0_IRQn, 0, 0);
	HAL_NVIC_EnableIRQ(DMA2_Stream0_IRQn);

}

/**
 * @brief GPIO Initialization Function
 * @param None
 * @retval None
 */
static void MX_GPIO_Init(void) {
	GPIO_InitTypeDef GPIO_InitStruct = { 0 };
	/* USER CODE BEGIN MX_GPIO_Init_1 */

	/* USER CODE END MX_GPIO_Init_1 */

	/* GPIO Ports Clock Enable */
	__HAL_RCC_GPIOC_CLK_ENABLE();
	__HAL_RCC_GPIOH_CLK_ENABLE();
	__HAL_RCC_GPIOA_CLK_ENABLE();
	__HAL_RCC_GPIOB_CLK_ENABLE();

	/*Configure GPIO pin Output Level */
	HAL_GPIO_WritePin(LD2_GPIO_Port, LD2_Pin, GPIO_PIN_RESET);

	/*Configure GPIO pin Output Level */
	HAL_GPIO_WritePin(GPIOB, DS1302_CLK_Pin | DS1302_DAT_Pin | DS1302_RST_Pin,
			GPIO_PIN_RESET);

	/*Configure GPIO pin : B1_Pin */
	GPIO_InitStruct.Pin = B1_Pin;
	GPIO_InitStruct.Mode = GPIO_MODE_IT_FALLING;
	GPIO_InitStruct.Pull = GPIO_NOPULL;
	HAL_GPIO_Init(B1_GPIO_Port, &GPIO_InitStruct);

	/*Configure GPIO pin : LD2_Pin */
	GPIO_InitStruct.Pin = LD2_Pin;
	GPIO_InitStruct.Mode = GPIO_MODE_OUTPUT_PP;
	GPIO_InitStruct.Pull = GPIO_NOPULL;
	GPIO_InitStruct.Speed = GPIO_SPEED_FREQ_LOW;
	HAL_GPIO_Init(LD2_GPIO_Port, &GPIO_InitStruct);

	/*Configure GPIO pin : JOY_SW_Pin */
	GPIO_InitStruct.Pin = JOY_SW_Pin;
	GPIO_InitStruct.Mode = GPIO_MODE_INPUT;
	GPIO_InitStruct.Pull = GPIO_PULLUP;
	HAL_GPIO_Init(JOY_SW_GPIO_Port, &GPIO_InitStruct);

	/*Configure GPIO pins : DS1302_CLK_Pin DS1302_DAT_Pin DS1302_RST_Pin */
	GPIO_InitStruct.Pin = DS1302_CLK_Pin | DS1302_DAT_Pin | DS1302_RST_Pin;
	GPIO_InitStruct.Mode = GPIO_MODE_OUTPUT_PP;
	GPIO_InitStruct.Pull = GPIO_NOPULL;
	GPIO_InitStruct.Speed = GPIO_SPEED_FREQ_LOW;
	HAL_GPIO_Init(GPIOB, &GPIO_InitStruct);

	/* USER CODE BEGIN MX_GPIO_Init_2 */

	/* USER CODE END MX_GPIO_Init_2 */
}

/* USER CODE BEGIN 4 */
void HAL_UART_RxCpltCallback(UART_HandleTypeDef *huart) {
	if (huart->Instance == USART2) {
		if (esp_rx_data == 'P' || esp_rx_data == 'p') {
			play_cmd = 1;
		} else if (esp_rx_data == 'F' || esp_rx_data == 'f') {
			play_cmd = 2;
		}
		HAL_UART_Receive_IT(&huart2, &esp_rx_data, 1);
	}
}
/* USER CODE END 4 */

/**
 * @brief  This function is executed in case of error occurrence.
 * @retval None
 */
void Error_Handler(void) {
	/* USER CODE BEGIN Error_Handler_Debug */
	/* User can add his own implementation to report the HAL error return state */
	__disable_irq();
	while (1) {
	}
	/* USER CODE END Error_Handler_Debug */
}
#ifdef USE_FULL_ASSERT
/**
  * @brief  Reports the name of the source file and the source line number
  *         where the assert_param error has occurred.
  * @param  file: pointer to the source file name
  * @param  line: assert_param error line source number
  * @retval None
  */
void assert_failed(uint8_t *file, uint32_t line)
{
  /* USER CODE BEGIN 6 */
  /* User can add his own implementation to report the file name and line number,
     ex: printf("Wrong parameters value: file %s on line %d\r\n", file, line) */
  /* USER CODE END 6 */
}
#endif /* USE_FULL_ASSERT */
